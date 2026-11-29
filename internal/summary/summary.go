// Package summary 把妙记内容交给模型写成会议纪要
package summary

import (
	"context"
	_ "embed"
	"fmt"
	"net/url"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/liasica/tiro/internal/llm"
)

//go:embed prompt.md
var defaultPrompt string

const (
	// 模型输出里参与人一行的前缀
	participantsPrefix = "参与人："

	// 纪要正文头部会议主题一行的前缀
	topicPrefix = "> 会议主题："

	// 文档标题的前缀
	titlePrefix = "会议纪要："

	// 飞书文档 Markdown 里会被当成语法的字符
	markdownSpecials = "\\`*_[]$~<"
)

var weekdays = [...]string{"周日", "周一", "周二", "周三", "周四", "周五", "周六"}

// 模型输出的节标题，模型漏写主题时不能把它们当成主题
var sectionNames = []string{"总结", "关键决策", "待办", "风险与卡点", "待确认", "会议章节"}

// chapterLine 匹配以时间开头的章节标题行，例如「03:14 确定接口改版的排期」
var chapterLine = regexp.MustCompile(`^\*{0,2}((?:\d{1,2}:)?\d{1,2}:\d{2})\*{0,2}[ \t\x{00a0}]+(\S.*)$`)

// DefaultPrompt 返回内置的纪要提示词
func DefaultPrompt() string {
	return strings.TrimSpace(defaultPrompt)
}

// Input 是生成一篇纪要所需的全部材料
type Input struct {
	Title         string
	MinuteURL     string
	StartedAt     time.Time
	Duration      time.Duration
	Glossary      string
	FeishuSummary string
	Transcript    string
}

// Result 是生成的纪要
type Result struct {
	// Title 是文档标题，由会议主题与日期组成
	Title string
	// Markdown 是文档正文，开头是主题、时间与参与人，结尾是妙记链接
	Markdown string
}

// Generate 调用模型生成纪要，prompt 为空时使用内置提示词
//
// 模型调用失败时换用路由里的下一个模型，每次调用的用量与结果都交给 onAttempt
func Generate(ctx context.Context, route llm.Route, prompt string, input Input, onAttempt func(llm.Usage, error)) (*Result, error) {
	if strings.TrimSpace(prompt) == "" {
		prompt = DefaultPrompt()
	}

	reply, usage, err := llm.Complete(ctx, route, prompt, buildUserMessage(input), onAttempt)
	if err != nil {
		return nil, err
	}

	result := compose(input, reply)

	result.Markdown += usageSection(usage)

	return result, nil
}

// buildUserMessage 把会议信息、术语表、飞书总结与逐字稿拼成给模型的输入
func buildUserMessage(input Input) string {
	var message strings.Builder

	message.WriteString("# 会议信息\n\n")
	_, _ = fmt.Fprintf(&message, "- 妙记标题：%s\n", input.Title)

	if !input.StartedAt.IsZero() {
		startedAt := input.StartedAt.Format("2006-01-02 15:04")

		_, _ = fmt.Fprintf(&message, "- 开始时间：%s（%s）\n", startedAt, weekdays[input.StartedAt.Weekday()])
	}

	if input.Duration > 0 {
		_, _ = fmt.Fprintf(&message, "- 时长：%s\n", FormatDuration(input.Duration))
	}

	// 术语表与飞书总结为空时整节不给，免得模型在纪要里提到「没有术语表」
	writeSection(&message, "术语表", input.Glossary)
	writeSection(&message, "飞书自动生成的总结", input.FeishuSummary)
	writeSection(&message, "逐字稿", input.Transcript)

	return message.String()
}

// writeSection 追加一个一级标题小节，内容为空时跳过
func writeSection(message *strings.Builder, title, text string) {
	if text = strings.TrimSpace(text); text == "" {
		return
	}

	_, _ = fmt.Fprintf(message, "\n# %s\n\n%s\n", title, text)
}

// compose 从模型输出里取出主题与参与人，拼成最终的文档标题与正文
//
// 模型没有按约定输出主题或参与人时，退回妙记标题并省略参与人
func compose(input Input, reply string) *Result {
	lines := strings.Split(stripCodeFence(reply), "\n")
	topic := strings.TrimSpace(input.Title)
	participants := ""

	topicTaken := false

	// 主题与参与人只会出现在正文开头，逐行消费直到遇到其他内容，节标题也属于其他内容
	for len(lines) > 0 {
		line := strings.TrimSpace(lines[0])

		switch {
		case line == "":
		case strings.HasPrefix(line, "# "):
			heading := strings.TrimSpace(strings.TrimPrefix(line, "# "))
			if topicTaken || slices.Contains(sectionNames, heading) {
				return finish(input, topic, participants, strings.Join(lines, "\n"))
			}

			if heading != "" {
				topic = heading
			}

			topicTaken = true
		case strings.HasPrefix(line, participantsPrefix):
			participants = strings.TrimSpace(strings.TrimPrefix(line, participantsPrefix))
		default:
			return finish(input, topic, participants, strings.Join(lines, "\n"))
		}

		lines = lines[1:]
	}

	return finish(input, topic, participants, "")
}

func finish(input Input, topic, participants, body string) *Result {
	if topic == "" {
		topic = "会议"
	}

	title := titlePrefix + topic

	if !input.StartedAt.IsZero() {
		title += " " + input.StartedAt.Format("2006年1月2日")
	}

	var markdown strings.Builder

	// 头部与尾部信息由程序填写，不依赖模型
	_, _ = fmt.Fprintf(&markdown, "> 会议主题：%s\n", EscapeMarkdown(topic))

	if !input.StartedAt.IsZero() {
		_, _ = fmt.Fprintf(&markdown, "> 会议时间：%s\n", meetingTime(input.StartedAt, input.Duration))
	}

	if participants != "" {
		_, _ = fmt.Fprintf(&markdown, "> 参与人：%s\n", participants)
	}

	markdown.WriteString("\n")
	markdown.WriteString(linkChapters(strings.TrimSpace(body), input.MinuteURL))
	markdown.WriteString("\n")

	if input.MinuteURL != "" {
		_, _ = fmt.Fprintf(&markdown, "\n# 相关链接\n\n- 妙记：[%s](%s)\n", EscapeMarkdown(orTitle(input.Title)), input.MinuteURL)
	}

	return &Result{Title: title, Markdown: markdown.String()}
}

// Topic 从纪要正文的头部取出会议主题，取不到时返回空串
func Topic(markdown string) string {
	line, _, _ := strings.Cut(strings.TrimSpace(markdown), "\n")
	if !strings.HasPrefix(line, topicPrefix) {
		return ""
	}

	topic := strings.TrimSpace(strings.TrimPrefix(line, topicPrefix))

	// 写入时转义过语法字符，这里还原
	var plain strings.Builder

	escaped := false

	for _, char := range topic {
		if !escaped && char == '\\' {
			escaped = true

			continue
		}

		escaped = false

		plain.WriteRune(char)
	}

	return plain.String()
}

// meetingTime 写出会议的日期与起止时间，例如「2026年10月12日（周一）14:02 - 14:21（GMT+08）」
func meetingTime(startedAt time.Time, duration time.Duration) string {
	text := startedAt.Format("2006年1月2日") + "（" + weekdays[startedAt.Weekday()] + "）" + startedAt.Format("15:04")

	if duration > 0 {
		text += " - " + startedAt.Add(duration).Format("15:04")
	}

	return text + "（GMT" + startedAt.Format("-07") + "）"
}

// linkChapters 把章节标题行开头的时间换成跳到妙记对应位置的链接，并把标题加粗
//
// 时间与标题之间用不换行空格连接，普通空格会被飞书文档吞掉
func linkChapters(body, minuteURL string) string {
	lines := strings.Split(body, "\n")

	for i, line := range lines {
		match := chapterLine.FindStringSubmatch(line)
		if match == nil {
			continue
		}

		stamp, heading := match[1], strings.TrimSpace(strings.Trim(match[2], "*"))
		if heading == "" {
			continue
		}

		if link := TimestampURL(minuteURL, stamp); link != "" {
			stamp = "[" + stamp + "](" + link + ")"
		}

		lines[i] = stamp + " **" + heading + "**"
	}

	return strings.Join(lines, "\n")
}

// TimestampURL 返回定位到某个时间的妙记链接，妙记链接为空或时间不合法时返回空串
func TimestampURL(minuteURL, stamp string) string {
	if minuteURL == "" {
		return ""
	}

	parsed, err := url.Parse(minuteURL)
	if err != nil {
		return ""
	}

	seconds := 0

	for part := range strings.SplitSeq(stamp, ":") {
		var value int

		value, err = strconv.Atoi(part)
		if err != nil {
			return ""
		}

		seconds = seconds*60 + value
	}

	// 妙记链接的 t 参数是毫秒
	query := parsed.Query()
	query.Set("t", strconv.Itoa(seconds*1000))
	parsed.RawQuery = query.Encode()

	return parsed.String()
}

// usageSection 写出文档末尾的模型消耗一节，接口没有返回用量时不写 token 数，不足 1 秒时不写耗时
func usageSection(usage llm.Usage) string {
	var section strings.Builder

	section.WriteString("\n# 模型消耗\n\n")
	_, _ = fmt.Fprintf(&section, "- 模型：%s\n", EscapeMarkdown(usage.Model))

	if usage.TotalTokens > 0 {
		_, _ = fmt.Fprintf(&section, "- 输入 Token：%s%s\n", GroupDigits(usage.PromptTokens), partOf("缓存命中", usage.CachedTokens))
		_, _ = fmt.Fprintf(&section, "- 输出 Token：%s%s\n", GroupDigits(usage.CompletionTokens), partOf("推理", usage.ReasoningTokens))
		_, _ = fmt.Fprintf(&section, "- 合计 Token：%s\n", GroupDigits(usage.TotalTokens))
	}

	if usage.Duration >= time.Second {
		_, _ = fmt.Fprintf(&section, "- 生成耗时：%s\n", FormatDuration(usage.Duration))
	}

	return section.String()
}

// partOf 写出「，其中缓存命中 1,024」这类补充说明，数量为 0 时返回空串
func partOf(label string, count int64) string {
	if count <= 0 {
		return ""
	}

	return "，其中" + label + " " + GroupDigits(count)
}

// GroupDigits 每三位加一个千位分隔符，例如 12345 写成 12,345
func GroupDigits(count int64) string {
	digits := strconv.FormatInt(count, 10)
	if count < 0 {
		return digits
	}

	var grouped strings.Builder

	for i, digit := range digits {
		if i > 0 && (len(digits)-i)%3 == 0 {
			grouped.WriteByte(',')
		}

		grouped.WriteRune(digit)
	}

	return grouped.String()
}

func orTitle(title string) string {
	if title = strings.TrimSpace(title); title != "" {
		return title
	}

	return "录音与逐字稿"
}

// stripCodeFence 去掉模型把整篇正文包进代码块时的首尾围栏
func stripCodeFence(reply string) string {
	text := strings.TrimSpace(reply)
	if !strings.HasPrefix(text, "```") {
		return text
	}

	lines := strings.Split(text, "\n")
	if len(lines) < 2 || strings.TrimSpace(lines[len(lines)-1]) != "```" {
		return text
	}

	return strings.TrimSpace(strings.Join(lines[1:len(lines)-1], "\n"))
}

// FormatDuration 把时长写成「1 小时 57 分 11 秒」的形式
func FormatDuration(duration time.Duration) string {
	total := int(duration.Round(time.Second).Seconds())
	hours, minutes, seconds := total/3600, total%3600/60, total%60

	var parts []string

	if hours > 0 {
		parts = append(parts, fmt.Sprintf("%d 小时", hours))
	}

	if minutes > 0 {
		parts = append(parts, fmt.Sprintf("%d 分", minutes))
	}

	if seconds > 0 || len(parts) == 0 {
		parts = append(parts, fmt.Sprintf("%d 秒", seconds))
	}

	return strings.Join(parts, " ")
}

// EscapeMarkdown 转义会被飞书文档 Markdown 当成语法的字符，用于程序填写的纯文本
func EscapeMarkdown(text string) string {
	var escaped strings.Builder

	for _, char := range text {
		if strings.ContainsRune(markdownSpecials, char) {
			escaped.WriteByte('\\')
		}

		escaped.WriteRune(char)
	}

	return escaped.String()
}
