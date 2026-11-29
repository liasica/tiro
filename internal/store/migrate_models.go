package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"slices"
	"strings"

	"github.com/liasica/tiro/internal/llm"
)

// 早期版本分开保存纪要模型接口与对话模型接口的设置项
const (
	legacyLLMBaseURL    = "llm_base_url"
	legacyLLMAPIKey     = "llm_api_key"
	legacyLLMModel      = "llm_model"
	legacyChatProviders = "chat_providers"
)

// legacySummaryProviderID 是由早期纪要模型接口转成的模型接口 ID
const legacySummaryProviderID = "summary"

// mergeModelSettings 把早期分开保存的纪要模型接口与对话模型接口转成统一的模型接口、纪要模型与对话模型
//
// 对话模型的 ID 沿用早期的「接口 ID:模型名」，已有对话选的模型保持不变；没有早期设置时什么都不做
func (s *Store) mergeModelSettings(ctx context.Context) error {
	legacyKeys := []string{legacyLLMBaseURL, legacyLLMAPIKey, legacyLLMModel, legacyChatProviders}

	values, err := s.Settings(ctx, legacyKeys...)
	if err != nil || len(values) == 0 {
		return err
	}

	var providers []Provider

	decodeSetting(values[legacyChatProviders], &providers)

	chatModels := make([]Route, 0)

	for _, provider := range providers {
		for _, model := range provider.Models {
			route := Route{
				ID:       provider.ID + ":" + model,
				Strategy: llm.StrategyBalance,
				Targets:  []RouteTarget{{ProviderID: provider.ID, Model: model, Weight: 1}},
			}

			// 早期有多个接口时模型名前加接口名称以便区分
			if len(providers) > 1 {
				route.Name = provider.DisplayName() + " · " + model
			}

			chatModels = append(chatModels, route)
		}
	}

	summary := Route{Strategy: llm.StrategyBalance}

	baseURL, apiKey, model := values[legacyLLMBaseURL], values[legacyLLMAPIKey], strings.TrimSpace(values[legacyLLMModel])

	if baseURL != "" && model != "" {
		summary.Targets = []RouteTarget{{ProviderID: summaryProvider(&providers, baseURL, apiKey, model), Model: model, Weight: 1}}
	}

	encoded := make(map[string]string, 3)

	for key, value := range map[string]any{KeyProviders: providers, KeySummaryModel: summary, KeyChatModels: chatModels} {
		var raw []byte

		if raw, err = json.Marshal(value); err != nil {
			return err
		}

		encoded[key] = string(raw)
	}

	var tx *sql.Tx

	if tx, err = s.db.BeginTx(ctx, nil); err != nil {
		return err
	}

	defer func() { _ = tx.Rollback() }()

	if err = upsertSettings(ctx, tx, encoded); err != nil {
		return err
	}

	_, err = tx.ExecContext(
		ctx,
		`DELETE FROM settings WHERE key IN (?, ?, ?, ?)`,
		legacyLLMBaseURL,
		legacyLLMAPIKey,
		legacyLLMModel,
		legacyChatProviders,
	)
	if err != nil {
		return err
	}

	return tx.Commit()
}

// summaryProvider 返回早期纪要模型接口对应的模型接口 ID：地址、密钥相同且同为 Chat Completions 的接口直接复用，否则新增一个
func summaryProvider(providers *[]Provider, baseURL, apiKey, model string) string {
	for i, provider := range *providers {
		if provider.BaseURL == baseURL && provider.APIKey == apiKey && provider.APIFormat() == llm.APIChatCompletions {
			if !slices.Contains(provider.Models, model) {
				(*providers)[i].Models = append((*providers)[i].Models, model)
			}

			return provider.ID
		}
	}

	// 早期的纪要只用 Chat Completions
	*providers = append(*providers, Provider{
		ID:      legacySummaryProviderID,
		BaseURL: baseURL,
		APIKey:  apiKey,
		API:     llm.APIChatCompletions,
		Models:  []string{model},
	})

	return legacySummaryProviderID
}
