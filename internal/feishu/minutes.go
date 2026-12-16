package feishu

import (
	"context"
	"html"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"time"
)

const (
	// 搜索接口的单页条数上限
	searchPageSize = 30

	// 一次查询最多返回这么多条，更早的不会返回，也没有任何提示
	searchMaxResults = 50

	// 一次查询的时间跨度上限
	searchMaxSpan = 30 * 24 * time.Hour

	// 时间段短于这个值时不再细分
	searchMinSpan = time.Minute
)

// 搜索结果的描述里形如「开始时间: 2026.10.12 14:30:05」的部分
var startTimePattern = regexp.MustCompile(`(\d{4})\.(\d{2})\.(\d{2}) (\d{2}:\d{2})`)

// MinuteSearch 是搜索妙记的条件，时间范围含 Since 不含 Until
type MinuteSearch struct {
	AccessToken string
	OwnerOpenID string
	Since       time.Time
	Until       time.Time
}

// FoundMinute 是搜索结果里的一条妙记，标题与开始时间取自展示文本，只用于预览
type FoundMinute struct {
	Token     string
	Title     string
	StartedAt string
}

// MinuteInfo 是妙记的基本信息
type MinuteInfo struct {
	Token     string
	Title     string
	URL       string
	OwnerID   string
	CreatedAt time.Time
	Duration  time.Duration
}

// MinuteArtifacts 是妙记的 AI 产物与逐字稿
type MinuteArtifacts struct {
	Summary    string `json:"summary"`
	Transcript string `json:"transcript"`
}

// SearchMinutes 搜索某个用户名下在一段时间内创建的全部妙记，按创建时间倒序排列
//
// 新妙记生成后约 6 分钟才会出现在搜索结果里
func (c *Client) SearchMinutes(ctx context.Context, search MinuteSearch) ([]FoundMinute, error) {
	var minutes []FoundMinute

	seen := make(map[string]struct{})

	for until := search.Until; until.After(search.Since); until = until.Add(-searchMaxSpan) {
		span := search

		span.Until = until

		if since := until.Add(-searchMaxSpan); since.After(search.Since) {
			span.Since = since
		}

		found, err := c.searchSpan(ctx, span)
		if err != nil {
			return nil, err
		}

		for _, minute := range found {
			if _, duplicated := seen[minute.Token]; duplicated || minute.Token == "" {
				continue
			}

			seen[minute.Token] = struct{}{}

			minutes = append(minutes, minute)
		}
	}

	return minutes, nil
}

// searchSpan 搜索一段时间，结果达到单次查询的上限时对半拆开分别再查
func (c *Client) searchSpan(ctx context.Context, search MinuteSearch) ([]FoundMinute, error) {
	minutes, err := c.searchPages(ctx, search)

	length := search.Until.Sub(search.Since)
	if err != nil || len(minutes) < searchMaxResults || length <= searchMinSpan {
		return minutes, err
	}

	// 请求里的时间精确到秒
	middle := search.Since.Add(length / 2).Truncate(time.Second)

	later, earlier := search, search

	later.Since = middle
	earlier.Until = middle

	if minutes, err = c.searchSpan(ctx, later); err != nil {
		return nil, err
	}

	var rest []FoundMinute

	rest, err = c.searchSpan(ctx, earlier)
	if err != nil {
		return nil, err
	}

	return append(minutes, rest...), nil
}

// searchPages 执行一次查询并翻完所有页
func (c *Client) searchPages(ctx context.Context, search MinuteSearch) ([]FoundMinute, error) {
	payload := map[string]any{
		"filter": map[string]any{
			"create_time": map[string]string{
				"start_time": search.Since.Format(time.RFC3339),
				"end_time":   search.Until.Format(time.RFC3339),
			},
			"owner_ids": []string{search.OwnerOpenID},
		},
		"sorter": "create_time_desc",
	}

	var (
		minutes   []FoundMinute
		pageToken string
	)

	for {
		query := url.Values{}
		query.Set("page_size", strconv.Itoa(searchPageSize))

		if pageToken != "" {
			query.Set("page_token", pageToken)
		}

		var page struct {
			Items []struct {
				Token       string `json:"token"`
				DisplayInfo string `json:"display_info"`
				MetaData    struct {
					Description string `json:"description"`
				} `json:"meta_data"`
			} `json:"items"`
			HasMore   bool   `json:"has_more"`
			PageToken string `json:"page_token"`
		}

		err := c.openAPI(ctx, apiRequest{
			method:      http.MethodPost,
			path:        "/open-apis/minutes/v1/minutes/search",
			accessToken: search.AccessToken,
			query:       query,
			payload:     payload,
		}, &page)
		if err != nil {
			return nil, err
		}

		for _, item := range page.Items {
			minutes = append(minutes, newFoundMinute(item.Token, item.DisplayInfo, item.MetaData.Description))
		}

		if !page.HasMore || page.PageToken == "" || page.PageToken == pageToken {
			return minutes, nil
		}

		pageToken = page.PageToken
	}
}

// newFoundMinute 从展示文本里取标题与开始时间，标题是第一行，取不到的留空
func newFoundMinute(minuteToken, displayInfo, description string) FoundMinute {
	title, _, _ := strings.Cut(displayInfo, "\n")

	minute := FoundMinute{Token: minuteToken, Title: strings.TrimSpace(html.UnescapeString(title))}

	if parts := startTimePattern.FindStringSubmatch(description); parts != nil {
		minute.StartedAt = parts[1] + "-" + parts[2] + "-" + parts[3] + " " + parts[4]
	}

	return minute
}

// MinuteInfo 读取妙记的标题、链接、创建时间与时长
func (c *Client) MinuteInfo(ctx context.Context, accessToken, minuteToken string) (*MinuteInfo, error) {
	var result struct {
		Minute struct {
			Token      string `json:"token"`
			Title      string `json:"title"`
			URL        string `json:"url"`
			OwnerID    string `json:"owner_id"`
			CreateTime string `json:"create_time"`
			Duration   string `json:"duration"`
		} `json:"minute"`
	}

	err := c.openAPI(ctx, apiRequest{
		method:      http.MethodGet,
		path:        "/open-apis/minutes/v1/minutes/" + url.PathEscape(minuteToken),
		accessToken: accessToken,
	}, &result)
	if err != nil {
		return nil, err
	}

	info := &MinuteInfo{
		Token:   minuteToken,
		Title:   result.Minute.Title,
		URL:     result.Minute.URL,
		OwnerID: result.Minute.OwnerID,
	}

	// 创建时间与时长都是毫秒数的字符串
	if milliseconds := parseMilliseconds(result.Minute.CreateTime); milliseconds > 0 {
		info.CreatedAt = time.UnixMilli(milliseconds)
	}

	info.Duration = time.Duration(parseMilliseconds(result.Minute.Duration)) * time.Millisecond

	return info, nil
}

// parseMilliseconds 解析毫秒数的字符串，不是数字时返回 0
func parseMilliseconds(text string) int64 {
	milliseconds, err := strconv.ParseInt(text, 10, 64)
	if err != nil {
		return 0
	}

	return milliseconds
}

// MinuteArtifacts 读取妙记的 AI 总结与逐字稿
func (c *Client) MinuteArtifacts(ctx context.Context, accessToken, minuteToken string) (*MinuteArtifacts, error) {
	var artifacts MinuteArtifacts

	err := c.openAPI(ctx, apiRequest{
		method:      http.MethodGet,
		path:        "/open-apis/minutes/v1/minutes/" + url.PathEscape(minuteToken) + "/artifacts",
		accessToken: accessToken,
	}, &artifacts)
	if err != nil {
		return nil, err
	}

	return &artifacts, nil
}
