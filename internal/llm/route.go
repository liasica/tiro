package llm

import (
	"context"
	"errors"
	"log/slog"
	"math/rand/v2"
	"net/url"
	"slices"
	"sync"
	"time"
)

// 模型的分配方式
const (
	// StrategyBalance 按权重随机挑选，失败时换用其余的模型
	StrategyBalance = "balance"
	// StrategyFailover 按配置顺序使用，前一个失败才换下一个
	StrategyFailover = "failover"
)

// 调用失败的模型在这段时间内排到最后
const failureCooldown = time.Minute

// errNoTarget 表示路由里没有可用的模型
var errNoTarget = errors.New("模型接口尚未配置")

// Target 是路由里的一个模型
type Target struct {
	Config

	// Weight 是均衡分配时的权重，不大于 0 时按 1 计
	Weight int
}

// Route 是一组可以互相替代的模型，每次调用按分配方式排出尝试顺序，前一个失败时换下一个
type Route struct {
	Strategy string
	Targets  []Target
}

// Single 用单个模型组成路由
func Single(config Config) Route {
	return Route{Targets: []Target{{Config: config}}}
}

// Configured 判断路由里是否有模型
func (r Route) Configured() bool {
	return len(r.Targets) > 0
}

// failures 记录模型最近一次调用失败的时间
var failures = struct {
	sync.Mutex

	at map[string]time.Time
}{at: make(map[string]time.Time)}

func targetKey(config Config) string {
	return config.BaseURL + "\x00" + config.APIKey + "\x00" + config.Model
}

// markFailed 记下模型调用失败，冷却期内排到最后
func markFailed(config Config, cause error) {
	failures.Lock()
	failures.at[targetKey(config)] = time.Now()
	failures.Unlock()

	slog.Warn(
		"模型调用失败",
		"host",
		hostOf(config.BaseURL),
		"model",
		config.Model,
		"error",
		cause,
	)
}

// markSucceeded 清除模型的失败记录
func markSucceeded(config Config) {
	failures.Lock()
	delete(failures.at, targetKey(config))
	failures.Unlock()
}

// order 排出这次调用依次尝试的模型：均衡时按权重随机排序，主备时按配置顺序；冷却期内的排到最后
func (r Route) order() []Config {
	targets := slices.Clone(r.Targets)

	if r.Strategy != StrategyFailover {
		shuffleByWeight(targets)
	}

	ready := make([]Config, 0, len(targets))

	var cooling []Config

	failures.Lock()

	for _, target := range targets {
		if failedAt, ok := failures.at[targetKey(target.Config)]; ok && time.Since(failedAt) < failureCooldown {
			cooling = append(cooling, target.Config)

			continue
		}

		ready = append(ready, target.Config)
	}

	failures.Unlock()

	return append(ready, cooling...)
}

// shuffleByWeight 按权重做不放回的随机抽取，权重越大越可能排在前面
func shuffleByWeight(targets []Target) {
	for i := range targets {
		total := 0

		for _, target := range targets[i:] {
			total += max(target.Weight, 1)
		}

		pick := rand.IntN(total)

		for j := i; j < len(targets); j++ {
			if pick -= max(targets[j].Weight, 1); pick < 0 {
				targets[i], targets[j] = targets[j], targets[i]

				break
			}
		}
	}
}

// Complete 用路由里的模型回答一轮系统提示词加用户内容，失败时换下一个模型
//
// 每次尝试的用量与结果都交给 onAttempt，出错的尝试也一样，接口已计费但内容不可用的调用也能统计到
func Complete(ctx context.Context, route Route, system, user string, onAttempt func(Usage, error)) (string, Usage, error) {
	var (
		reply string
		usage Usage
		err   = errNoTarget
	)

	for _, config := range route.order() {
		reply, usage, err = complete(ctx, config, system, user)

		if onAttempt != nil {
			onAttempt(usage, err)
		}

		if err == nil {
			markSucceeded(config)

			return reply, usage, nil
		}

		if ctx.Err() != nil {
			break
		}

		markFailed(config, err)
	}

	return reply, usage, err
}

// complete 用一个模型完成一轮问答，按接口格式选用 Chat Completions 或 Responses
func complete(ctx context.Context, config Config, system, user string) (string, Usage, error) {
	if config.API != APIResponses {
		return Chat(ctx, config, system, user)
	}

	startedAt := time.Now()

	reply, usage, _, err := streamResponses(ctx, config, responsesRequest{
		instructions: system,
		input:        []Message{{Role: RoleUser, Content: user}},
	}, nil)

	usage.Duration = time.Since(startedAt)

	return reply.Content, usage, err
}

// hostOf 取接口地址的主机名用于日志，不带路径与密钥
func hostOf(baseURL string) string {
	if parsed, err := url.Parse(baseURL); err == nil && parsed.Host != "" {
		return parsed.Host
	}

	return baseURL
}
