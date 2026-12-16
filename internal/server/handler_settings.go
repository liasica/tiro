package server

import (
	"context"
	"crypto/rand"
	"encoding/json"
	"net/http"
	"net/url"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/liasica/tiro/internal/llm"
	"github.com/liasica/tiro/internal/store"
	"github.com/liasica/tiro/internal/summary"
)

const (
	maxFolderNameChars    = 50
	maxMinTranscriptChars = 100000
	maxPollIntervalSecond = 86400

	// 测试连接的超时与回显长度
	llmTestTimeout    = 60 * time.Second
	llmTestReplyChars = 200

	maxProviders       = 10
	maxProviderModels  = 50
	maxProviderNameLen = 30

	maxChatModels   = 20
	maxRouteTargets = 20
	maxRouteWeight  = 100
	maxRouteNameLen = 30
	maxRouteIDLen   = 128

	// 获取模型列表的超时
	llmModelsTimeout = 30 * time.Second
)

// settingsView 是返回给前端的设置，密钥只给出是否已设置
type settingsView struct {
	Feishu struct {
		AppID        string `json:"app_id"`
		AppSecretSet bool   `json:"app_secret_set"`
	} `json:"feishu"`
	Providers           []providerView `json:"providers"`
	SummaryModel        store.Route    `json:"summary_model"`
	PollIntervalSeconds int            `json:"poll_interval_seconds"`
	FolderName          string         `json:"folder_name"`
	MinTranscriptChars  int            `json:"min_transcript_chars"`
	Concurrency         int            `json:"concurrency"`
	Glossary            string         `json:"glossary"`
	Prompt              string         `json:"prompt"`
	PromptIsDefault     bool           `json:"prompt_is_default"`
	Chat                struct {
		Models    []store.Route `json:"models"`
		DefaultID string        `json:"default_id"`
	} `json:"chat"`
	Bot struct {
		Connected   bool    `json:"connected"`
		Error       string  `json:"error"`
		ConnectedAt *string `json:"connected_at"`
	} `json:"bot"`
}

// providerView 是返回给前端的模型接口，密钥只给出是否已设置
type providerView struct {
	ID        string   `json:"id"`
	Name      string   `json:"name"`
	BaseURL   string   `json:"base_url"`
	API       string   `json:"api"`
	APIKeySet bool     `json:"api_key_set"`
	Models    []string `json:"models"`
}

// providerInput 是模型接口的可写字段，ID 由前端生成，密钥留空表示不修改
type providerInput struct {
	ID      string   `json:"id"`
	Name    string   `json:"name"`
	BaseURL string   `json:"base_url"`
	API     string   `json:"api"`
	APIKey  string   `json:"api_key"`
	Models  []string `json:"models"`
}

// chatInput 整体替换对话模型与默认模型
type chatInput struct {
	Models    []store.Route `json:"models"`
	DefaultID string        `json:"default_id"`
}

// llmInput 是初始化向导填写的模型接口，保存时新增一个模型接口并设为纪要模型
type llmInput struct {
	BaseURL string `json:"base_url"`
	Model   string `json:"model"`
	APIKey  string `json:"api_key"`
}

// settingsInput 是修改设置的请求体，只处理出现的字段；模型接口、纪要模型与对话模型整体替换
type settingsInput struct {
	LLM                 *llmInput        `json:"llm"`
	Providers           *[]providerInput `json:"providers"`
	SummaryModel        *store.Route     `json:"summary_model"`
	Chat                *chatInput       `json:"chat"`
	PollIntervalSeconds *int             `json:"poll_interval_seconds"`
	FolderName          *string          `json:"folder_name"`
	MinTranscriptChars  *int             `json:"min_transcript_chars"`
	Concurrency         *int             `json:"concurrency"`
	Glossary            *string          `json:"glossary"`
	Prompt              *string          `json:"prompt"`
}

func newSettingsView(config *store.Config) settingsView {
	var view settingsView

	view.Feishu.AppID = config.AppID
	view.Feishu.AppSecretSet = config.AppSecret != ""
	view.SummaryModel = withTargets(config.Summary)
	view.PollIntervalSeconds = int(config.PollInterval.Seconds())
	view.FolderName = config.FolderName
	view.MinTranscriptChars = config.MinTranscriptChars
	view.Concurrency = config.Concurrency
	view.Glossary = config.Glossary
	view.Prompt = config.Prompt
	view.PromptIsDefault = config.Prompt == ""

	if view.PromptIsDefault {
		view.Prompt = summary.DefaultPrompt()
	}

	view.Providers = make([]providerView, 0, len(config.Providers))

	for _, provider := range config.Providers {
		view.Providers = append(view.Providers, providerView{
			ID:        provider.ID,
			Name:      provider.Name,
			BaseURL:   provider.BaseURL,
			API:       provider.APIFormat(),
			APIKeySet: provider.APIKey != "",
			Models:    provider.Models,
		})
	}

	view.Chat.Models = make([]store.Route, 0, len(config.ChatModels))

	for _, route := range config.ChatModels {
		view.Chat.Models = append(view.Chat.Models, withTargets(route))
	}

	if len(config.ChatModels) > 0 {
		defaultModel, _ := config.ChatModel("")

		view.Chat.DefaultID = defaultModel.ID
	}

	return view
}

// withTargets 把空的模型列表换成空数组，前端不用处理 null
func withTargets(route store.Route) store.Route {
	if route.Targets == nil {
		route.Targets = []store.RouteTarget{}
	}

	return route
}

// respondSettings 读取最新配置并返回
func (s *Server) respondSettings(w http.ResponseWriter, r *http.Request) {
	config, err := s.store.Config(r.Context())
	if err != nil {
		writeInternalError(w, err)

		return
	}

	view := newSettingsView(config)

	if s.bot != nil {
		status := s.bot.Status()

		view.Bot.Connected = status.Connected
		view.Bot.Error = status.Error
		view.Bot.ConnectedAt = timeText(status.ConnectedAt)
	}

	writeJSON(w, http.StatusOK, view)
}

// handleSettingsGet 返回当前设置
func (s *Server) handleSettingsGet(w http.ResponseWriter, r *http.Request, _ *store.User) {
	s.respondSettings(w, r)
}

// handleSettingsPut 修改设置
func (s *Server) handleSettingsPut(w http.ResponseWriter, r *http.Request, _ *store.User) {
	var input settingsInput
	if err := readJSON(r, &input); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())

		return
	}

	values, folderChanged, message := s.collectSettings(r.Context(), input)
	if message != "" {
		writeError(w, http.StatusBadRequest, message)

		return
	}

	if len(values) > 0 {
		if err := s.store.SetSettings(r.Context(), values); err != nil {
			writeInternalError(w, err)

			return
		}
	}

	// 文件夹改名后，后续纪要放进按新名字创建的文件夹
	if folderChanged {
		if err := s.store.ClearUserFolders(r.Context()); err != nil {
			writeInternalError(w, err)

			return
		}
	}

	s.worker.Wake()
	s.respondSettings(w, r)
}

// collectSettings 校验请求并整理成待写入的设置项，校验不通过时 message 非空
func (s *Server) collectSettings(ctx context.Context, input settingsInput) (values map[string]string, folderChanged bool, message string) {
	values = make(map[string]string)

	config, err := s.store.Config(ctx)
	if err != nil {
		message = "读取当前设置失败: " + err.Error()

		return
	}

	if input.LLM != nil {
		if message = collectQuickSetup(input.LLM, config, values); message != "" {
			return
		}
	} else if message = collectModels(input, config, values); message != "" {
		return
	}

	if input.PollIntervalSeconds != nil {
		seconds := *input.PollIntervalSeconds
		if seconds < int(store.MinPollInterval.Seconds()) || seconds > maxPollIntervalSecond {
			message = "检查间隔需在 " + strconv.Itoa(int(store.MinPollInterval.Seconds())) + " 秒到 " +
				strconv.Itoa(maxPollIntervalSecond) + " 秒之间"

			return
		}

		values[store.KeyPollInterval] = strconv.Itoa(seconds)
	}

	if input.FolderName != nil {
		name := strings.TrimSpace(*input.FolderName)
		if name == "" || utf8.RuneCountInString(name) > maxFolderNameChars {
			message = "文件夹名不能为空，且不超过 " + strconv.Itoa(maxFolderNameChars) + " 个字"

			return
		}

		folderChanged = name != config.FolderName
		values[store.KeyFolderName] = name
	}

	if input.MinTranscriptChars != nil {
		chars := *input.MinTranscriptChars
		if chars < 0 || chars > maxMinTranscriptChars {
			message = "逐字稿最短字数需在 0 到 " + strconv.Itoa(maxMinTranscriptChars) + " 之间"

			return
		}

		values[store.KeyMinTranscriptChars] = strconv.Itoa(chars)
	}

	if input.Concurrency != nil {
		concurrency := *input.Concurrency
		if concurrency < 1 || concurrency > store.MaxConcurrency {
			message = "同时生成条数需在 1 到 " + strconv.Itoa(store.MaxConcurrency) + " 之间"

			return
		}

		values[store.KeyConcurrency] = strconv.Itoa(concurrency)
	}

	if input.Glossary != nil {
		values[store.KeyGlossary] = strings.TrimSpace(*input.Glossary)
	}

	if input.Prompt != nil {
		prompt := strings.TrimSpace(*input.Prompt)

		// 与内置提示词相同时按默认处理，内置提示词更新后能自动跟上
		if prompt == summary.DefaultPrompt() {
			prompt = ""
		}

		values[store.KeyPrompt] = prompt
	}

	return
}

// collectQuickSetup 用初始化向导填写的接口地址、密钥与模型名新增一个模型接口，并设为纪要模型
func collectQuickSetup(input *llmInput, config *store.Config, values map[string]string) string {
	provider := store.Provider{
		ID:      newProviderID(config.Providers),
		BaseURL: strings.TrimRight(strings.TrimSpace(input.BaseURL), "/"),
		APIKey:  strings.TrimSpace(input.APIKey),
		Models:  []string{strings.TrimSpace(input.Model)},
	}

	switch {
	case !validBaseURL(provider.BaseURL):
		return "接口地址需以 http:// 或 https:// 开头"
	case provider.Models[0] == "":
		return "模型名不能为空"
	case len(config.Providers) >= maxProviders:
		return "模型接口最多 " + strconv.Itoa(maxProviders) + " 个"
	}

	route := store.Route{
		Strategy: llm.StrategyBalance,
		Targets:  []store.RouteTarget{{ProviderID: provider.ID, Model: provider.Models[0], Weight: 1}},
	}

	return encodeSettings(values, map[string]any{
		store.KeyProviders:    append(slices.Clone(config.Providers), provider),
		store.KeySummaryModel: route,
	})
}

// collectModels 校验模型接口、纪要模型与对话模型并写入 values，校验不通过时返回提示
//
// 三项可以分开提交，提交后的模型接口仍要覆盖纪要模型与对话模型用到的每一个模型
func collectModels(input settingsInput, config *store.Config, values map[string]string) string {
	if input.Providers == nil && input.SummaryModel == nil && input.Chat == nil {
		return ""
	}

	next := modelSettings{
		providers: config.Providers,
		summary:   config.Summary,
		chat:      config.ChatModels,
		defaultID: config.ChatDefaultModel,
	}

	var message string

	if input.Providers != nil {
		if next.providers, message = cleanProviders(*input.Providers, config); message != "" {
			return message
		}
	}

	if input.SummaryModel != nil {
		if next.summary, message = cleanRoute(*input.SummaryModel, next.providers, "纪要模型"); message != "" {
			return message
		}
	}

	if input.Chat != nil {
		if next.chat, next.defaultID, message = cleanChatModels(*input.Chat, next.providers); message != "" {
			return message
		}
	}

	if message = unusedTargets(next.providers, next.summary, next.chat); message != "" {
		return message
	}

	return encodeSettings(values, map[string]any{
		store.KeyProviders:        next.providers,
		store.KeySummaryModel:     next.summary,
		store.KeyChatModels:       next.chat,
		store.KeyChatDefaultModel: next.defaultID,
	})
}

// modelSettings 是模型接口、纪要模型与对话模型的全部设置
type modelSettings struct {
	providers []store.Provider
	summary   store.Route
	chat      []store.Route
	defaultID string
}

// encodeSettings 把设置项写入 values，字符串原样写入，其余编码成 JSON
func encodeSettings(values map[string]string, items map[string]any) string {
	for key, item := range items {
		if text, ok := item.(string); ok {
			values[key] = text

			continue
		}

		encoded, err := json.Marshal(item)
		if err != nil {
			return "保存模型设置失败: " + err.Error()
		}

		values[key] = string(encoded)
	}

	return ""
}

// providerIDPattern 是模型接口 ID 的格式
var providerIDPattern = regexp.MustCompile(`^[a-z0-9]{4,32}$`)

// cleanProviders 校验提交的模型接口列表
func cleanProviders(input []providerInput, config *store.Config) ([]store.Provider, string) {
	if len(input) > maxProviders {
		return nil, "模型接口最多 " + strconv.Itoa(maxProviders) + " 个"
	}

	providers := make([]store.Provider, 0, len(input))
	seen := make(map[string]bool, len(input))

	for _, item := range input {
		provider, message := cleanProvider(item, config)
		if message != "" {
			return nil, message
		}

		if seen[provider.ID] {
			return nil, "模型接口的 ID 重复"
		}

		seen[provider.ID] = true
		providers = append(providers, provider)
	}

	return providers, ""
}

// cleanProvider 校验一个模型接口，沿用已保存的密钥，校验不通过时返回提示
func cleanProvider(item providerInput, config *store.Config) (store.Provider, string) {
	provider := store.Provider{
		ID:      strings.TrimSpace(item.ID),
		Name:    strings.TrimSpace(item.Name),
		BaseURL: strings.TrimRight(strings.TrimSpace(item.BaseURL), "/"),
		API:     item.API,
		APIKey:  strings.TrimSpace(item.APIKey),
	}

	switch {
	case provider.API != "" && provider.API != llm.APIChatCompletions && provider.API != llm.APIResponses:
		return provider, "模型接口的格式无效"
	case !providerIDPattern.MatchString(provider.ID):
		return provider, "模型接口的 ID 无效"
	case !validBaseURL(provider.BaseURL):
		return provider, "模型接口的地址需以 http:// 或 https:// 开头"
	case utf8.RuneCountInString(provider.Name) > maxProviderNameLen:
		return provider, "模型接口的名称不超过 " + strconv.Itoa(maxProviderNameLen) + " 个字"
	}

	for _, model := range item.Models {
		if model = strings.TrimSpace(model); model != "" && !slices.Contains(provider.Models, model) {
			provider.Models = append(provider.Models, model)
		}
	}

	if len(provider.Models) == 0 {
		return provider, "每个模型接口至少勾选一个模型"
	}

	if len(provider.Models) > maxProviderModels {
		return provider, "每个模型接口最多勾选 " + strconv.Itoa(maxProviderModels) + " 个模型"
	}

	// 密钥留空时沿用这个接口已保存的密钥；地址换了不沿用，避免把密钥发到新地址
	if existing, found := config.FindProvider(provider.ID); found && provider.APIKey == "" && provider.BaseURL == existing.BaseURL {
		provider.APIKey = existing.APIKey
	}

	return provider, ""
}

// cleanChatModels 校验对话模型，默认模型不在列表里时取第一个
func cleanChatModels(input chatInput, providers []store.Provider) ([]store.Route, string, string) {
	if len(input.Models) > maxChatModels {
		return nil, "", "对话模型最多 " + strconv.Itoa(maxChatModels) + " 个"
	}

	routes := make([]store.Route, 0, len(input.Models))
	seen := make(map[string]bool, len(input.Models))
	defaultID := ""

	for _, item := range input.Models {
		route, message := cleanRoute(item, providers, "对话模型「"+item.DisplayName()+"」")
		if message != "" {
			return nil, "", message
		}

		switch {
		case route.ID == "" || len(route.ID) > maxRouteIDLen || route.ID == store.SummaryModelID:
			return nil, "", "对话模型的 ID 无效"
		case seen[route.ID]:
			return nil, "", "对话模型的 ID 重复"
		}

		seen[route.ID] = true
		routes = append(routes, route)

		if route.ID == input.DefaultID || defaultID == "" {
			defaultID = route.ID
		}
	}

	return routes, defaultID, ""
}

// cleanRoute 校验一个模型的分配方式与组成，label 是提示里的名称
func cleanRoute(input store.Route, providers []store.Provider, label string) (store.Route, string) {
	route := store.Route{
		ID:       strings.TrimSpace(input.ID),
		Name:     strings.TrimSpace(input.Name),
		Strategy: input.Strategy,
		Targets:  make([]store.RouteTarget, 0, len(input.Targets)),
	}

	if route.Strategy == "" {
		route.Strategy = llm.StrategyBalance
	}

	switch {
	case route.Strategy != llm.StrategyBalance && route.Strategy != llm.StrategyFailover:
		return route, label + "的分配方式无效"
	case utf8.RuneCountInString(route.Name) > maxRouteNameLen:
		return route, "对话模型的名称不超过 " + strconv.Itoa(maxRouteNameLen) + " 个字"
	case len(input.Targets) == 0:
		return route, label + "至少选择一个模型"
	case len(input.Targets) > maxRouteTargets:
		return route, label + "最多选择 " + strconv.Itoa(maxRouteTargets) + " 个模型"
	}

	seen := make(map[store.RouteTarget]bool, len(input.Targets))

	for _, target := range input.Targets {
		target.Model = strings.TrimSpace(target.Model)
		if target.Weight == 0 {
			target.Weight = 1
		}

		key := store.RouteTarget{ProviderID: target.ProviderID, Model: target.Model}

		switch {
		case target.Weight < 1 || target.Weight > maxRouteWeight:
			return route, label + "的权重需在 1 到 " + strconv.Itoa(maxRouteWeight) + " 之间"
		case seen[key]:
			return route, label + "里有重复的模型"
		case !targetAvailable(providers, target):
			return route, label + "里的模型 " + target.Model + " 不在模型接口已勾选的模型中"
		}

		seen[key] = true

		route.Targets = append(route.Targets, target)
	}

	return route, ""
}

// unusedTargets 检查纪要模型与对话模型用到的模型都还在模型接口里，返回提示
func unusedTargets(providers []store.Provider, summaryModel store.Route, chatModels []store.Route) string {
	labels := []string{"纪要模型"}
	routes := []store.Route{summaryModel}

	for _, route := range chatModels {
		labels = append(labels, "对话模型「"+route.DisplayName()+"」")
		routes = append(routes, route)
	}

	for i, route := range routes {
		for _, target := range route.Targets {
			if !targetAvailable(providers, target) {
				return labels[i] + "仍在使用模型 " + target.Model + "，需先从中移除"
			}
		}
	}

	return ""
}

// targetAvailable 判断模型所在的接口还在、且模型仍被勾选
func targetAvailable(providers []store.Provider, target store.RouteTarget) bool {
	for _, provider := range providers {
		if provider.ID == target.ProviderID {
			return slices.Contains(provider.Models, target.Model)
		}
	}

	return false
}

// newProviderID 生成一个不重复的模型接口 ID，格式与前端生成的一致
func newProviderID(providers []store.Provider) string {
	const chars = "abcdefghijklmnopqrstuvwxyz0123456789"

	for {
		random := make([]byte, 8)

		_, _ = rand.Read(random)

		for i, b := range random {
			random[i] = chars[int(b)%len(chars)]
		}

		id := string(random)

		if !slices.ContainsFunc(providers, func(provider store.Provider) bool { return provider.ID == id }) {
			return id
		}
	}
}

func validBaseURL(baseURL string) bool {
	parsed, err := url.Parse(baseURL)

	return err == nil && (parsed.Scheme == "http" || parsed.Scheme == "https") && parsed.Host != ""
}

// handleLLMTest 向模型发一条短消息，返回是否连通
//
// 给出 provider_id 时用这个模型接口已保存的地址与密钥，否则用请求里的地址与密钥（初始化向导）
func (s *Server) handleLLMTest(w http.ResponseWriter, r *http.Request, _ *store.User) {
	var input struct {
		ProviderID string `json:"provider_id"`
		BaseURL    string `json:"base_url"`
		Model      string `json:"model"`
		APIKey     string `json:"api_key"`
	}

	if err := readJSON(r, &input); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())

		return
	}

	config, err := s.store.Config(r.Context())
	if err != nil {
		writeInternalError(w, err)

		return
	}

	model := strings.TrimSpace(input.Model)
	baseURL := strings.TrimRight(strings.TrimSpace(input.BaseURL), "/")
	target := llm.Config{BaseURL: baseURL, Model: model, APIKey: strings.TrimSpace(input.APIKey), API: store.DefaultAPIFormat(baseURL)}

	if input.ProviderID != "" {
		provider, found := config.FindProvider(input.ProviderID)
		if !found {
			writeJSON(w, http.StatusOK, map[string]any{"ok": false, "error": "模型接口不存在"})

			return
		}

		target = provider.LLMConfig(model)
	}

	if !validBaseURL(target.BaseURL) || target.Model == "" {
		writeJSON(w, http.StatusOK, map[string]any{"ok": false, "error": "接口地址与模型名都需要填写"})

		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), llmTestTimeout)
	defer cancel()

	startedAt := time.Now()

	var reply string

	reply, _, err = llm.Complete(ctx, llm.Single(target), "", "这是一次连接测试，只回复「连接正常」四个字", nil)
	if err != nil {
		writeJSON(w, http.StatusOK, map[string]any{"ok": false, "error": err.Error()})

		return
	}

	reply = strings.TrimSpace(reply)
	if utf8.RuneCountInString(reply) > llmTestReplyChars {
		reply = string([]rune(reply)[:llmTestReplyChars]) + "…"
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"ok":         true,
		"reply":      reply,
		"latency_ms": time.Since(startedAt).Milliseconds(),
	})
}

// handleLLMModels 读取模型接口提供的模型列表，供勾选模型
func (s *Server) handleLLMModels(w http.ResponseWriter, r *http.Request, _ *store.User) {
	var input struct {
		BaseURL string `json:"base_url"`
		APIKey  string `json:"api_key"`
		// ProviderID 指定沿用哪个模型接口已保存的密钥
		ProviderID string `json:"provider_id"`
	}

	if err := readJSON(r, &input); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())

		return
	}

	config, err := s.store.Config(r.Context())
	if err != nil {
		writeInternalError(w, err)

		return
	}

	target := llm.Config{
		BaseURL: strings.TrimRight(strings.TrimSpace(input.BaseURL), "/"),
		APIKey:  strings.TrimSpace(input.APIKey),
	}

	if !validBaseURL(target.BaseURL) {
		writeJSON(w, http.StatusOK, map[string]any{"ok": false, "error": "接口地址需以 http:// 或 https:// 开头"})

		return
	}

	// 没填密钥时沿用已保存的，但只在地址没变的情况下，避免把密钥发到别的地址
	if saved, found := config.FindProvider(input.ProviderID); found && target.APIKey == "" && target.BaseURL == saved.BaseURL {
		target.APIKey = saved.APIKey
	}

	ctx, cancel := context.WithTimeout(r.Context(), llmModelsTimeout)
	defer cancel()

	var models []llm.ModelInfo

	models, err = llm.ListModels(ctx, target)
	if err != nil {
		writeJSON(w, http.StatusOK, map[string]any{"ok": false, "error": err.Error()})

		return
	}

	type modelView struct {
		ID      string `json:"id"`
		OwnedBy string `json:"owned_by"`
	}

	items := make([]modelView, 0, len(models))
	for _, model := range models {
		items = append(items, modelView{ID: model.ID, OwnedBy: model.OwnedBy})
	}

	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "models": items})
}
