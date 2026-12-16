import type { RecordStatus } from './api'

// 生成按钮的文案：已生成过的是重新生成，失败的是重试，其余是生成
export function generateLabel(status: RecordStatus) {
  return status === 'done' ? '重新生成' : status === 'failed' ? '重试' : '生成'
}

// 请求成功时至少持续 ms 毫秒，让按钮的加载动画完整播放一次
export function atLeast<T>(p: Promise<T>, ms = 500): Promise<T> {
  return Promise.all([p, new Promise((r) => setTimeout(r, ms))]).then(([v]) => v)
}
