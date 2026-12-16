package store

import (
	"context"
	"encoding/json"
	"net/url"
	"slices"
	"strconv"
	"time"

	"github.com/liasica/tiro/internal/llm"
)

// 运行参数的默认值与上下限
const (
	DefaultPollInterval       = 2 * time.Minute
	MinPollInterval           = 30 * time.Second
	DefaultFolderName         = "会议纪要"
	DefaultMinTranscriptChars = 200
	DefaultConcurrency        = 3
	MaxConcurrency            = 10
)

// SummaryModelID 是未添加对话模型时沿用纪要模型的那一项
const SummaryModelID = "summary"

// Provider 是一个模型接口，Models 是勾选给纪要与对话选用的模型
type Provider struct {
	ID      string `json:"id"`
	Name    string `json:"name"`
	BaseURL string `json:"base_url"`
	APIKey  string `json:"api_key"`
	// API 是接口格式，为空时按地址推断
	API    string   `json:"api"`
	Models []string `json:"models"`
}

// APIFormat 返回接口格式：没有指定时，OpenAI 官方地址用 Responses，其余用 Chat Completions
func (p Provider) APIFormat() string {
	if p.API == llm.APIChatCompletions || p.API == llm.APIResponses {
		return p.API
	}

	return DefaultAPIFormat(p.BaseURL)
}

// DefaultAPIFormat 按接口地址推断格式，OpenAI 官方的新模型只在 Responses 里支持推理与工具调用同时使用
func DefaultAPIFormat(baseURL string) string {
	if parsed, err := url.Parse(baseURL); err == nil && parsed.Hostname() == "api.openai.com" {
		return llm.APIResponses
	}

	return llm.APIChatCompletions
}

// DisplayName 返回接口展示用的名称，没填名称时用接口地址的主机名
func (p Provider) DisplayName() string {
	if p.Name != "" {
		return p.Name
	}

	if parsed, err := url.Parse(p.BaseURL); err == nil && parsed.Host != "" {
		return parsed.Host
	}

	return p.BaseURL
}

// LLMConfig 返回用这个接口调用指定模型的连接参数
func (p Provider) LLMConfig(model string) llm.Config {
	return llm.Config{BaseURL: p.BaseURL, APIKey: p.APIKey, Model: model, API: p.APIFormat()}
}

// RouteTarget 是模型里的一项：哪个接口上的哪个模型，以及均衡分配时的权重
type RouteTarget struct {
	ProviderID string `json:"provider_id"`
	Model      string `json:"model"`
	Weight     int    `json:"weight"`
}

// Route 是纪要或对话使用的一个模型，由一个或多个接口上的模型组成，调用时按分配方式选用，失败时换下一个
type Route struct {
	// ID 与 Name 只有对话模型使用
	ID       string        `json:"id"`
	Name     string        `json:"name"`
	Strategy string        `json:"strategy"`
	Targets  []RouteTarget `json:"targets"`
}

// DisplayName 返回模型展示用的名称，没填名称时用第一个模型的名字
func (r Route) DisplayName() string {
	if r.Name != "" || len(r.Targets) == 0 {
		return r.Name
	}

	return r.Targets[0].Model
}

// ChatModel 是对话可选的一个模型
type ChatModel struct {
	ID    string
	Name  string
	Route llm.Route
}

// Config 是从设置表读出的全部运行配置
type Config struct {
	AppID     string
	AppSecret string
	// Providers 是后台添加的模型接口，纪要与对话从中选用模型
	Providers []Provider
	// Summary 是生成纪要使用的模型
	Summary Route
	// ChatModels 是对话可选的模型，为空时对话沿用纪要的模型
	ChatModels         []Route
	ChatDefaultModel   string
	PollInterval       time.Duration
	FolderName         string
	MinTranscriptChars int
	// Concurrency 是同时生成纪要的条数
	Concurrency int
	Glossary    string
	// Prompt 为空表示使用内置提示词
	Prompt     string
	LastSyncAt time.Time
}

// Config 读取运行配置，未设置的项取默认值
func (s *Store) Config(ctx context.Context) (*Config, error) {
	values, err := s.Settings(
		ctx,
		KeyFeishuAppID,
		KeyFeishuAppSecret,
		KeyProviders,
		KeySummaryModel,
		KeyChatModels,
		KeyChatDefaultModel,
		KeyPollInterval,
		KeyFolderName,
		KeyMinTranscriptChars,
		KeyConcurrency,
		KeyGlossary,
		KeyPrompt,
		KeyLastSyncAt,
	)
	if err != nil {
		return nil, err
	}

	config := &Config{
		AppID:              values[KeyFeishuAppID],
		AppSecret:          values[KeyFeishuAppSecret],
		ChatDefaultModel:   values[KeyChatDefaultModel],
		PollInterval:       DefaultPollInterval,
		FolderName:         DefaultFolderName,
		MinTranscriptChars: DefaultMinTranscriptChars,
		Concurrency:        DefaultConcurrency,
		Glossary:           values[KeyGlossary],
		Prompt:             values[KeyPrompt],
	}

	// 解析不了时当作没有配置
	decodeSetting(values[KeyProviders], &config.Providers)
	decodeSetting(values[KeySummaryModel], &config.Summary)
	decodeSetting(values[KeyChatModels], &config.ChatModels)

	if seconds, ok := parseNumber(values[KeyPollInterval]); ok && seconds > 0 {
		config.PollInterval = max(time.Duration(seconds)*time.Second, MinPollInterval)
	}

	if name := values[KeyFolderName]; name != "" {
		config.FolderName = name
	}

	if chars, ok := parseNumber(values[KeyMinTranscriptChars]); ok && chars >= 0 {
		config.MinTranscriptChars = int(chars)
	}

	if concurrency, ok := parseNumber(values[KeyConcurrency]); ok && concurrency > 0 {
		config.Concurrency = int(min(concurrency, MaxConcurrency))
	}

	if seconds, ok := parseNumber(values[KeyLastSyncAt]); ok {
		config.LastSyncAt = fromUnix(seconds)
	}

	return config, nil
}

// decodeSetting 解析 JSON 格式的设置项，为空或解析不了时保持零值
func decodeSetting(raw string, target any) {
	if raw != "" {
		_ = json.Unmarshal([]byte(raw), target)
	}
}

// parseNumber 解析整数，第二个返回值表示是否解析成功
func parseNumber(text string) (int64, bool) {
	number, err := strconv.ParseInt(text, 10, 64)

	return number, err == nil
}

// AppConfigured 判断飞书应用凭据是否已配置
func (c *Config) AppConfigured() bool {
	return c.AppID != "" && c.AppSecret != ""
}

// FindProvider 按 ID 找模型接口
func (c *Config) FindProvider(id string) (Provider, bool) {
	for _, provider := range c.Providers {
		if id != "" && provider.ID == id {
			return provider, true
		}
	}

	return Provider{}, false
}

// resolve 把模型换成调用用的路由，接口已删除或模型已取消勾选的项跳过
func (c *Config) resolve(route Route) llm.Route {
	resolved := llm.Route{Strategy: route.Strategy}

	for _, target := range route.Targets {
		provider, ok := c.FindProvider(target.ProviderID)
		if !ok || !slices.Contains(provider.Models, target.Model) {
			continue
		}

		resolved.Targets = append(resolved.Targets, llm.Target{Config: provider.LLMConfig(target.Model), Weight: target.Weight})
	}

	return resolved
}

// SummaryModel 返回生成纪要使用的模型
func (c *Config) SummaryModel() llm.Route {
	return c.resolve(c.Summary)
}

// LLMConfigured 判断纪要模型是否已配置
func (c *Config) LLMConfigured() bool {
	return c.SummaryModel().Configured()
}

// ChatModelOptions 返回对话可选的模型，没有添加对话模型时沿用纪要的模型
func (c *Config) ChatModelOptions() []ChatModel {
	if len(c.ChatModels) == 0 {
		summary := c.SummaryModel()
		if !summary.Configured() {
			return nil
		}

		return []ChatModel{{ID: SummaryModelID, Name: summary.Targets[0].Model, Route: summary}}
	}

	options := make([]ChatModel, 0, len(c.ChatModels))

	for _, route := range c.ChatModels {
		if resolved := c.resolve(route); resolved.Configured() {
			options = append(options, ChatModel{ID: route.ID, Name: route.DisplayName(), Route: resolved})
		}
	}

	return options
}

// ChatModel 按 ID 选出对话模型，找不到时依次退回默认模型与第一个模型，没有可用模型时第二个返回值为 false
func (c *Config) ChatModel(id string) (ChatModel, bool) {
	options := c.ChatModelOptions()

	for _, wanted := range []string{id, c.ChatDefaultModel} {
		for _, option := range options {
			if wanted != "" && option.ID == wanted {
				return option, true
			}
		}
	}

	if len(options) == 0 {
		return ChatModel{}, false
	}

	return options[0], true
}
