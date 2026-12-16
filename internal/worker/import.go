package worker

import (
	"context"
	"log/slog"
	"time"

	"github.com/liasica/tiro/internal/feishu"
	"github.com/liasica/tiro/internal/store"
)

// UnlistedMinutes 是一段时间内的搜索结果，Total 是搜到的总数，Minutes 是其中还没有入库的
type UnlistedMinutes struct {
	Total   int
	Minutes []feishu.FoundMinute
}

// ImportFailure 是一条没能导入的妙记与原因
type ImportFailure struct {
	MinuteToken string
	Reason      string
}

// ImportResult 是一次导入的结果，Imported 不含已经入库的妙记
type ImportResult struct {
	Imported int
	Failures []ImportFailure
}

// FindUnlisted 搜索用户名下在 since 与 until 之间创建的妙记，挑出还没有入库的
func (w *Worker) FindUnlisted(ctx context.Context, user *store.User, since, until time.Time) (*UnlistedMinutes, error) {
	config, err := w.store.Config(ctx)
	if err != nil {
		return nil, err
	}

	var accessToken string

	accessToken, err = w.AccessToken(ctx, config, user)
	if err != nil {
		return nil, err
	}

	var minutes []feishu.FoundMinute

	minutes, err = w.feishu.SearchMinutes(ctx, feishu.MinuteSearch{
		AccessToken: accessToken,
		OwnerOpenID: user.OpenID,
		Since:       since,
		Until:       until,
	})
	if err != nil {
		return nil, w.handleAuthError(ctx, config, user, err)
	}

	var known map[string]struct{}

	known, err = w.store.KnownMinuteTokens(ctx, user.ID)
	if err != nil {
		return nil, err
	}

	result := &UnlistedMinutes{Total: len(minutes)}

	for _, minute := range minutes {
		if _, seen := known[minute.Token]; !seen {
			result.Minutes = append(result.Minutes, minute)
		}
	}

	return result, nil
}

// ImportMinutes 把妙记逐条登记入库，generate 为真时排队生成纪要，否则标为已跳过
//
// 已经入库的保持原样，单条读取失败不影响其余妙记
func (w *Worker) ImportMinutes(ctx context.Context, user *store.User, minuteTokens []string, generate bool) (*ImportResult, error) {
	config, err := w.store.Config(ctx)
	if err != nil {
		return nil, err
	}

	var accessToken string

	accessToken, err = w.AccessToken(ctx, config, user)
	if err != nil {
		return nil, err
	}

	result := &ImportResult{}

	for _, minuteToken := range minuteTokens {
		var info *feishu.MinuteInfo

		info, err = w.feishu.MinuteInfo(ctx, accessToken, minuteToken)
		if err != nil && (feishu.IsAuthorizationInvalid(err) || ctx.Err() != nil) {
			return nil, w.handleAuthError(ctx, config, user, err)
		}

		if err != nil {
			slog.Warn("读取妙记信息失败", "token", minuteToken, "error", err)

			result.Failures = append(result.Failures, ImportFailure{MinuteToken: minuteToken, Reason: err.Error()})

			continue
		}

		record := newRecord(user.ID, info)

		if !generate {
			record.Status = store.StatusSkipped
			record.Reason = "导入时未选择生成纪要"
		}

		var inserted bool

		inserted, err = w.store.InsertMinute(ctx, record)
		if err != nil {
			return nil, err
		}

		if inserted {
			result.Imported++
		}
	}

	if generate && result.Imported > 0 {
		w.Wake()
	}

	return result, nil
}
