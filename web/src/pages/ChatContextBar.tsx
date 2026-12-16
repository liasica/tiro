import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query'
import { Files, X } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { Button, Checkbox, ring, Segmented, Spinner, thinScroll } from '@/components/prestigeui/settings-ui'
import { cn } from '@/lib/utils'
import { RangeFilter } from '../components/RangeFilter'
import { ErrorLine, Input, Modal, RecordStatusBadge } from '../components/ui'
import type { ChatContext, ContextMinute, MinuteRecord, Scope } from '../lib/api'
import { api } from '../lib/api'
import { MAX_CONTEXT_MINUTES } from '../lib/chat'
import { formatTime } from '../lib/format'

const PICKER_PAGE_SIZE = 20

// 输入框上方的上下文选择：范围、时间段、手动选择的妙记
export function ContextBar({
  admin,
  context,
  minutes,
  onChange,
}: {
  admin: boolean
  context: ChatContext
  minutes: ContextMinute[]
  onChange: (context: ChatContext, minutes?: ContextMinute[]) => void
}) {
  const [picking, setPicking] = useState(false)
  const count = context.minute_ids.length

  // 已选妙记按 minute_ids 的顺序还原，缺少标题的条目只保留编号
  const selected = context.minute_ids.map((id) => minutes.find((m) => m.id === id) ?? { id, title: '', minute_created_at: null })

  return (
    <div className="flex flex-wrap items-center gap-2">
      {admin && (
        <Segmented<Scope>
          label="范围"
          value={context.scope}
          onChange={(scope) => onChange({ ...context, scope })}
          options={[
            { value: 'mine', label: '我的' },
            { value: 'all', label: '全部成员' },
          ]}
        />
      )}

      <RangeFilter
        label="时间段"
        size="sm"
        start={context.start_date}
        end={context.end_date}
        onChange={(start_date, end_date) => onChange({ ...context, start_date, end_date })}
      />

      {count > 0 ? (
        <Chip onOpen={() => setPicking(true)} onClear={() => onChange({ ...context, minute_ids: [] }, [])} clearLabel="清除已选妙记">
          <Files className="size-3.5" />
          已选 {count} 条妙记
        </Chip>
      ) : (
        <Button size="sm" variant="ghost" onClick={() => setPicking(true)}>
          <Files className="size-3.5" />
          选择妙记
        </Button>
      )}

      {picking && (
        <MinutePicker
          scope={context.scope}
          initial={selected}
          onClose={() => setPicking(false)}
          onApply={(list) => {
            onChange({ ...context, minute_ids: list.map((m) => m.id) }, list)
            setPicking(false)
          }}
        />
      )}
    </div>
  )
}

function Chip({ children, onOpen, onClear, clearLabel }: { children: ReactNode; onOpen: () => void; onClear: () => void; clearLabel: string }) {
  return (
    <span className="inline-flex h-8 max-w-full items-center rounded-[10px] bg-(--dash-panel) text-[13.5px] font-medium shadow-[inset_0_0_0_1px_rgba(0,0,0,0.12)] dark:bg-transparent dark:shadow-[inset_0_0_0_1px_rgba(255,255,255,0.14)]">
      <button type="button" onClick={onOpen} className={cn('inline-flex h-full min-w-0 cursor-pointer items-center gap-1.5 rounded-[10px] pr-1 pl-3 whitespace-nowrap', ring)}>
        {children}
      </button>
      <button type="button" onClick={onClear} className={cn('mr-0.5 grid size-7 cursor-pointer place-items-center rounded-[8px] text-foreground/45 transition-colors hover:bg-foreground/[0.06] hover:text-foreground', ring)} aria-label={clearLabel} title={clearLabel}>
        <X className="size-3.5" />
      </button>
    </span>
  )
}

function MinutePicker({
  scope,
  initial,
  onApply,
  onClose,
}: {
  scope: Scope
  initial: ContextMinute[]
  onApply: (list: ContextMinute[]) => void
  onClose: () => void
}) {
  const [selected, setSelected] = useState<ContextMinute[]>(initial)
  const [text, setText] = useState('')
  const [q, setQ] = useState('')

  // 输入停顿后再按标题搜索
  useEffect(() => {
    const t = window.setTimeout(() => setQ(text.trim()), 300)
    return () => window.clearTimeout(t)
  }, [text])

  const list = useInfiniteQuery({
    queryKey: ['minute-picker', scope, q],
    queryFn: ({ pageParam }) => api.minutes({ page: pageParam, page_size: PICKER_PAGE_SIZE, status: '', scope, q }),
    initialPageParam: 1,
    getNextPageParam: (last, all) => (all.length * PICKER_PAGE_SIZE < last.total ? all.length + 1 : undefined),
    placeholderData: keepPreviousData,
  })

  // 翻页期间有新妙记入库时，相邻两页可能出现同一条，按 id 去重
  const rows: MinuteRecord[] = []
  const seen = new Set<number>()
  for (const page of list.data?.pages ?? []) {
    for (const r of page.items) {
      if (!seen.has(r.id)) {
        seen.add(r.id)
        rows.push(r)
      }
    }
  }

  const chosen = new Set(selected.map((m) => m.id))
  const full = selected.length >= MAX_CONTEXT_MINUTES

  const toggle = (r: MinuteRecord) =>
    setSelected((s) => {
      if (s.some((m) => m.id === r.id)) return s.filter((m) => m.id !== r.id)
      if (s.length >= MAX_CONTEXT_MINUTES) return s
      return [...s, { id: r.id, title: r.title, minute_created_at: r.minute_created_at }]
    })

  return (
    <Modal
      title="选择妙记"
      onClose={onClose}
      footer={
        <>
          <span className="mr-auto self-center text-xs text-foreground/50 tabular-nums">
            已选 {selected.length} / {MAX_CONTEXT_MINUTES}
          </span>
          <Button variant="ghost" onClick={onClose}>
            取消
          </Button>
          <Button variant="primary" onClick={() => onApply(selected)}>
            确定
          </Button>
        </>
      }
    >
      <Input autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder="搜索妙记标题" spellCheck={false} />

      {selected.length > 0 && (
        <div className="mt-3 flex max-h-[76px] flex-wrap gap-1.5 overflow-y-auto">
          {selected.map((m) => (
            <span key={m.id} className="inline-flex h-6 max-w-full items-center gap-1 rounded-[7px] bg-foreground/[0.06] pr-1 pl-2 text-xs">
              <span className="truncate">{m.title || '未命名妙记'}</span>
              <button
                type="button"
                onClick={() => setSelected((s) => s.filter((x) => x.id !== m.id))}
                className="shrink-0 rounded p-0.5 text-foreground/50 hover:text-foreground"
                aria-label={`移除 ${m.title || '未命名妙记'}`}
              >
                <X className="size-3" />
              </button>
            </span>
          ))}
        </div>
      )}

      <div className={cn('mt-3 max-h-[min(46dvh,360px)] overflow-y-auto rounded-[12px] border border-foreground/[0.09]', thinScroll)}>
        {list.isPending && (
          <div className="grid h-28 place-items-center">
            <Spinner />
          </div>
        )}
        {list.isError && (
          <div className="p-3">
            <ErrorLine error={list.error} onRetry={() => list.refetch()} />
          </div>
        )}
        {list.data && rows.length === 0 && <p className="py-10 text-center text-[13px] text-foreground/65">{q ? '没有符合条件的妙记' : '暂无妙记'}</p>}
        {rows.map((r) => {
          const checked = chosen.has(r.id)
          const disabled = !checked && full
          return (
            <label
              key={r.id}
              className={cn(
                'flex items-start gap-3 border-b border-foreground/[0.08] px-3 py-2.5 last:border-0',
                disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer hover:bg-foreground/[0.04]',
              )}
            >
              <Checkbox label={r.title || r.minute_token} checked={checked} disabled={disabled} onChange={() => toggle(r)} />
              <span className="min-w-0 flex-1">
                <span className={cn('block truncate text-sm', !r.title && 'text-foreground/50')}>{r.title || r.minute_token}</span>
                <span className="block truncate text-xs text-foreground/50 tabular-nums">
                  {formatTime(r.minute_created_at)}
                  {scope === 'all' && <span className="ml-3">{r.owner.name}</span>}
                </span>
              </span>
              <RecordStatusBadge status={r.status} />
            </label>
          )
        })}
        {list.hasNextPage && (
          <div className="border-t border-foreground/[0.08] p-1.5">
            <Button size="sm" variant="ghost" className="w-full" busy={list.isFetchingNextPage} onClick={() => list.fetchNextPage()}>
              加载更多
            </Button>
          </div>
        )}
      </div>
    </Modal>
  )
}
