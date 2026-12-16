import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Button, Checkbox, Spinner, thinScroll } from '@/components/prestigeui/settings-ui'
import { cn } from '@/lib/utils'
import { RangeFields } from '../components/RangeFields'
import { ErrorLine, Modal } from '../components/ui'
import type { UnlistedMinute } from '../lib/api'
import { api } from '../lib/api'
import { rangePresets } from '../lib/chat'
import { useToast } from '../lib/toast'

// 每次请求导入的条数，分批提交以显示进度
const BATCH_SIZE = 10

interface Range {
  start: string
  end: string
}

// 日期区间的问题，可以查找时返回空串
function rangeError({ start, end }: Range) {
  if (!start || !end) return '选择开始与结束日期'
  if (start > end) return '开始日期不能晚于结束日期'
  const limit = new Date(`${start}T00:00:00`)
  limit.setFullYear(limit.getFullYear() + 1)
  return new Date(`${end}T00:00:00`) >= limit ? '时间范围最长 1 年' : ''
}

// 按时间导入：先查出时间范围内还没有列出的妙记，确认后分批导入
export function ImportMinutes({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const [range, setRange] = useState<Range>(() => {
    const preset = rangePresets().find((p) => p.label === '最近 30 天')
    return { start: preset?.start ?? '', end: preset?.end ?? '' }
  })
  const [searched, setSearched] = useState<Range | null>(null)
  const [generate, setGenerate] = useState(true)
  const [progress, setProgress] = useState(0)

  const error = rangeError(range)
  const current = searched !== null && searched.start === range.start && searched.end === range.end

  const found = useQuery({
    queryKey: ['unlisted', searched],
    queryFn: () => api.unlistedMinutes(searched?.start ?? '', searched?.end ?? ''),
    enabled: current,
    staleTime: 0,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  })
  const searching = current && found.isFetching
  const items = current && !searching && !found.isError ? found.data?.items : undefined
  const total = found.data?.total ?? 0

  let summary = '查找时间范围内还没有列出的妙记'
  if (searching) summary = '正在查找'
  else if (items && total === 0) summary = '这段时间没有妙记'
  else if (items) summary = `共 ${total} 条妙记，${items.length > 0 ? `${items.length} 条未列出` : '都已列出'}`

  const run = useMutation({
    mutationFn: async (minutes: UnlistedMinute[]) => {
      const total = { imported: 0, failed: 0, reason: '' }
      setProgress(0)
      for (let i = 0; i < minutes.length; i += BATCH_SIZE) {
        const batch = minutes.slice(i, i + BATCH_SIZE)
        const result = await api.importMinutes(
          batch.map((m) => m.minute_token),
          generate,
        )
        total.imported += result.imported
        total.failed += result.failures.length
        total.reason ||= result.failures[0]?.reason ?? ''
        setProgress(i + batch.length)
      }
      return total
    },
    onSuccess: ({ imported, failed, reason }) => {
      if (failed > 0) {
        toast(`已导入 ${imported} 条，${failed} 条失败：${reason}`, 'err')
        found.refetch()
        return
      }
      toast(generate ? `已导入 ${imported} 条，加入生成队列` : `已导入 ${imported} 条`)
      onClose()
    },
    // 中途出错时前面的批次已经入库，重新查找后只剩没导入的
    onError: (e) => {
      toast(e.message, 'err')
      found.refetch()
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['minutes'] })
      qc.invalidateQueries({ queryKey: ['stats'] })
    },
  })

  const search = (next: Range) => {
    setRange(next)
    if (rangeError(next)) return
    if (searched?.start === next.start && searched.end === next.end) found.refetch()
    else setSearched(next)
  }

  return (
    <Modal
      title="按时间导入"
      size="lg"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {run.isPending ? '关闭' : '取消'}
          </Button>
          {items && items.length > 0 ? (
            <Button variant="primary" disabled={run.isPending} onClick={() => run.mutate(items)}>
              {run.isPending && <Spinner />}
              {run.isPending ? `正在导入 ${progress} / ${items.length}` : `导入 ${items.length} 条`}
            </Button>
          ) : (
            <Button variant="primary" busy={searching} disabled={error !== ''} onClick={() => search(range)}>
              查找
            </Button>
          )}
        </>
      }
    >
      <fieldset disabled={run.isPending} className="m-0 min-w-0 border-0 p-0">
        <RangeFields
          start={range.start}
          end={range.end}
          onChange={(start, end) => setRange({ start, end })}
          onPreset={(start, end) => search({ start, end })}
          hint="包含开始与结束当天，最长 1 年，只查找本人名下的妙记"
          error={error}
        />

        <p className="mt-4 text-[13px] text-foreground/65 tabular-nums">{summary}</p>
        {/* 高度固定，查找与改日期时弹窗不变形 */}
        <div className={cn('mt-2 h-[min(34dvh,260px)] overflow-y-auto rounded-[12px] border border-foreground/[0.09]', thinScroll)}>
          {searching && (
            <div className="grid h-full place-items-center">
              <Spinner />
            </div>
          )}
          {current && !searching && found.isError && (
            <div className="p-3">
              <ErrorLine error={found.error} onRetry={() => found.refetch()} />
            </div>
          )}
          {items?.map((m) => (
            <div key={m.minute_token} className="flex items-baseline justify-between gap-4 border-b border-foreground/[0.06] px-3.5 py-2">
              <span className={cn('truncate text-[13.5px]', !m.title && 'text-foreground/50')}>{m.title || m.minute_token}</span>
              <span className="shrink-0 text-xs text-foreground/50 tabular-nums">{m.started_at}</span>
            </div>
          ))}
        </div>

        <label className="mt-4 flex cursor-pointer items-start gap-2.5">
          <Checkbox label="导入后生成纪要" checked={generate} onChange={setGenerate} />
          <span>
            <span className="block text-[13.5px] leading-[18px] font-medium">导入后生成纪要</span>
            <span className="mt-1 block text-[12.5px] text-foreground/55">每条妙记生成一篇飞书文档并私聊通知；不勾选时标为已跳过，可在列表里逐条生成</span>
          </span>
        </label>
      </fieldset>
    </Modal>
  )
}
