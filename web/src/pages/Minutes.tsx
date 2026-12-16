import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CalendarPlus, FileText, Plus } from 'lucide-react'
import { lazy, Suspense, useEffect, useRef, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router'
import { panelSurface } from '@/components/prestigeui/dashboard-ui'
import { Button, Segmented, Spinner } from '@/components/prestigeui/settings-ui'
import { useWide } from '@/components/prestigeui/sidebar-ui'
import { DataTable, ViewTabs, type Column, type View } from '@/components/prestigeui/table-ui'
import { cn } from '@/lib/utils'
import { GenerateButton } from '../components/GenerateButton'
import { Pager } from '../components/Pager'
import { RangeFilter } from '../components/RangeFilter'
import { Avatar, ErrorLine, Input, Modal, PageHeader, RecordStatusBadge } from '../components/ui'
import type { MinuteRecord, RecordStatus, Scope, Stats } from '../lib/api'
import { api } from '../lib/api'
import { formatCount, formatDuration, formatTime, formatTokens } from '../lib/format'
import { useToast } from '../lib/toast'
import { ImportMinutes } from './ImportMinutes'

// 详情抽屉含 Markdown 渲染，按需加载
const MinuteDrawer = lazy(() => import('./MinuteDrawer').then((m) => ({ default: m.MinuteDrawer })))

const PAGE_SIZES = [20, 50, 100]
const DEFAULT_PAGE_SIZE = 100

const statusViews: View[] = [
  { id: 'all', label: '全部' },
  { id: 'pending', label: '排队中' },
  { id: 'processing', label: '生成中' },
  { id: 'done', label: '已生成' },
  { id: 'failed', label: '失败' },
  { id: 'skipped', label: '已跳过' },
]

const isStatus = (v: string | null): v is RecordStatus => v !== 'all' && statusViews.some((o) => o.id === v)

const isDate = (v: string | null): v is string => v !== null && /^\d{4}-\d{2}-\d{2}$/.test(v)

// 纪要记录页：统计、筛选、列表、详情抽屉；筛选条件与页码记在地址里
export function Minutes({ admin }: { admin: boolean }) {
  const [params, setParams] = useSearchParams()
  const rawStatus = params.get('status')
  const rawFrom = params.get('from')
  const rawTo = params.get('to')
  const status: RecordStatus | '' = isStatus(rawStatus) ? rawStatus : ''
  const from = isDate(rawFrom) ? rawFrom : ''
  const to = isDate(rawTo) ? rawTo : ''
  const scope: Scope = admin && params.get('scope') === 'all' ? 'all' : 'mine'
  const page = Math.max(1, Number(params.get('page')) || 1)
  const pageSize = PAGE_SIZES.find((size) => String(size) === params.get('size')) ?? DEFAULT_PAGE_SIZE
  const [openId, setOpenId] = useState<number | null>(null)
  const [dialog, setDialog] = useState<'add' | 'import' | null>(null)
  const listTop = useRef<HTMLDivElement>(null)

  // 除翻页外，改任何条件都回到第一页；值为空串时从地址里去掉
  const update = (patch: Record<string, string>) => {
    const next = new URLSearchParams(params)
    next.delete('page')
    for (const [k, v] of Object.entries(patch)) {
      if (v === '') next.delete(k)
      else next.set(k, v)
    }
    setParams(next, { replace: true })
  }

  const stats = useQuery({
    queryKey: ['stats', scope],
    queryFn: () => api.stats(scope),
    refetchInterval: (q) => ((q.state.data?.pending ?? 0) > 0 ? 5000 : 30000),
  })

  const busy = (stats.data?.pending ?? 0) > 0
  const list = useQuery({
    queryKey: ['minutes', { scope, status, from, to, page, pageSize }],
    queryFn: () => api.minutes({ page, page_size: pageSize, status, scope, start_date: from, end_date: to }),
    placeholderData: keepPreviousData,
    refetchInterval: (q) => (busy || q.state.data?.items.some((r) => r.status === 'pending' || r.status === 'processing') ? 5000 : 30000),
  })

  const total = list.data?.total ?? 0
  const pages = Math.max(1, Math.ceil(total / pageSize))

  const goTo = (next: number) => {
    update({ page: next > 1 ? String(next) : '' })
    // 列表顶部已滚出视口时回到顶部，从第一行开始看新的一页
    if ((listTop.current?.getBoundingClientRect().top ?? 0) < 0) listTop.current?.scrollIntoView()
  }

  // 记录减少后当前页可能超出末页，此时跳到末页
  const overflow = list.isSuccess && !list.isPlaceholderData && page > pages
  useEffect(() => {
    if (!overflow) return
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        if (pages > 1) next.set('page', String(pages))
        else next.delete('page')
        return next
      },
      { replace: true },
    )
  }, [overflow, pages, setParams])

  const columns = useColumns({ admin, showOwner: scope === 'all', onOpen: setOpenId })

  return (
    <div>
      <PageHeader
        title="纪要"
        description={stats.data && <span className="tabular-nums">最近检查 {formatTime(stats.data.last_sync_at)}</span>}
        actions={
          admin && (
            <>
              <Segmented<Scope>
                label="范围"
                value={scope}
                onChange={(v) => update({ scope: v === 'all' ? v : '' })}
                options={[
                  { value: 'mine', label: '我的' },
                  { value: 'all', label: '全部成员' },
                ]}
              />
              <Button onClick={() => setDialog('import')}>
                <CalendarPlus className="size-4" />
                按时间导入
              </Button>
              <Button variant="primary" onClick={() => setDialog('add')}>
                <Plus className="size-4" />
                添加妙记
              </Button>
            </>
          )
        }
      />

      <StatsStrip stats={stats.data} />

      <div ref={listTop} className="mt-6 mb-3 flex scroll-mt-4 flex-wrap items-center gap-2">
        <ViewTabs label="状态" views={statusViews} value={status || 'all'} onChange={(v) => update({ status: v === 'all' ? '' : v })} />
        <RangeFilter label="妙记时间" start={from} end={to} onChange={(start, end) => update({ from: start, to: end })} />
        {list.isFetching && !list.isPending && <Spinner className="ml-1 text-foreground/45" />}
      </div>

      {list.isError && (
        <div className="mb-3">
          <ErrorLine error={list.error} onRetry={() => list.refetch()} />
        </div>
      )}

      <DataTable
        label="纪要"
        columns={columns}
        rows={list.data?.items ?? []}
        getRowId={(r) => r.id}
        onRowClick={(r) => setOpenId(r.id)}
        empty={list.isPending ? <Spinner /> : status || from || to ? '没有符合条件的记录' : '暂无记录'}
        className={cn('transition-opacity duration-150', list.isPlaceholderData && 'opacity-50')}
      />

      {total > 0 && (
        <Pager
          page={Math.min(page, pages)}
          pages={pages}
          total={total}
          onChange={goTo}
          pageSize={pageSize}
          pageSizes={PAGE_SIZES}
          onPageSizeChange={(size) => update({ size: size === DEFAULT_PAGE_SIZE ? '' : String(size) })}
        />
      )}

      {openId !== null && (
        <Suspense fallback={null}>
          <MinuteDrawer id={openId} admin={admin} onClose={() => setOpenId(null)} />
        </Suspense>
      )}
      {admin && dialog === 'import' && <ImportMinutes onClose={() => setDialog(null)} />}
      {admin && dialog === 'add' && <AddMinute onClose={() => setDialog(null)} onAdded={(r) => setOpenId(r.id)} />}
    </div>
  )
}

function StatsStrip({ stats }: { stats?: Stats }) {
  const cells: { label: string; value?: string; tone?: string; title?: string }[] = [
    { label: '总数', value: stats && formatCount(stats.total) },
    { label: '已生成', value: stats && formatCount(stats.done) },
    { label: '待处理', value: stats && formatCount(stats.pending), tone: stats?.pending ? 'text-warn' : undefined },
    { label: '失败', value: stats && formatCount(stats.failed), tone: stats?.failed ? 'text-err' : undefined },
    { label: '已跳过', value: stats && formatCount(stats.skipped) },
    { label: '累计 Token', value: stats && formatTokens(stats.total_tokens), title: stats && `${formatCount(stats.total_tokens)} Token` },
  ]
  return (
    <dl className={cn('grid grid-cols-3 gap-px overflow-clip bg-(--dash-line-soft) md:grid-cols-6', panelSurface, 'bg-(--dash-line-soft)')}>
      {cells.map((c) => (
        <div key={c.label} title={c.title} className="bg-(--dash-panel) px-4 py-3.5 sm:px-5">
          <dt className="text-[12.5px] text-foreground/55">{c.label}</dt>
          <dd className={cn('mt-0.5 text-[22px] leading-8 font-semibold tracking-[-0.02em] tabular-nums', c.tone)}>{c.value ?? '–'}</dd>
        </div>
      ))}
    </dl>
  )
}

function useColumns({ admin, showOwner, onOpen }: { admin: boolean; showOwner: boolean; onOpen: (id: number) => void }): Column<MinuteRecord>[] {
  const wide = useWide()
  // 多一列所有者时，表格更宽才把时间单独成列，之前写在标题下方
  const timeFrom = showOwner ? '3xl' : '2xl'
  const detailFrom = showOwner ? '5xl' : '4xl'

  return [
    {
      id: 'title',
      header: '标题',
      minWidth: 150,
      cell: (r) => (
        <div className="min-w-0">
          <div className="flex min-w-0 items-baseline gap-2.5">
            <button
              type="button"
              onClick={() => onOpen(r.id)}
              className={cn('max-w-full shrink-0 cursor-pointer truncate text-left font-medium', !r.title && 'font-normal text-foreground/50')}
            >
              {r.title || r.minute_token}
            </button>
            {r.reason && (r.status === 'failed' || r.status === 'skipped') && (
              <span className="hidden min-w-0 flex-1 truncate text-[12.5px] text-foreground/50 @2xl/table:block" title={r.reason}>
                {r.reason}
              </span>
            )}
          </div>
          <div className={cn('truncate text-xs text-foreground/50 tabular-nums', showOwner ? '@3xl/table:hidden' : '@2xl/table:hidden')}>
            {formatTime(r.minute_created_at)}
            {showOwner && <span className="ml-2">{r.owner.name}</span>}
          </div>
        </div>
      ),
    },
    ...(showOwner
      ? [
          {
            id: 'owner',
            header: '所有者',
            width: 128,
            showFrom: timeFrom,
            cell: (r) => (
              <span className="flex min-w-0 items-center gap-2 text-foreground/70">
                <Avatar src={r.owner.avatar_url} name={r.owner.name} size={20} />
                <span className="truncate">{r.owner.name}</span>
              </span>
            ),
          } satisfies Column<MinuteRecord>,
        ]
      : []),
    {
      id: 'time',
      header: '妙记时间',
      width: 150,
      showFrom: timeFrom,
      cell: (r) => <span className="text-foreground/65 tabular-nums">{formatTime(r.minute_created_at)}</span>,
    },
    {
      id: 'duration',
      header: '时长',
      width: 116,
      align: 'end',
      showFrom: detailFrom,
      cell: (r) => <span className="text-foreground/65">{formatDuration(r.duration_seconds)}</span>,
    },
    {
      id: 'tokens',
      header: 'Token',
      width: 88,
      align: 'end',
      showFrom: detailFrom,
      title: (r) => (r.total_tokens > 0 ? formatCount(r.total_tokens) : undefined),
      cell: (r) => <span className="text-foreground/65">{formatTokens(r.total_tokens)}</span>,
    },
    {
      id: 'status',
      header: '状态',
      width: 108,
      cell: (r) => <RecordStatusBadge status={r.status} />,
    },
    {
      id: 'doc',
      header: '纪要',
      width: 84,
      showFrom: 'xl',
      cell: (r) =>
        r.doc_url ? (
          <a href={r.doc_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-accent hover:text-accent-strong">
            <FileText className="size-3.5" />
            打开
          </a>
        ) : (
          <span className="text-foreground/35">—</span>
        ),
    },
    ...(admin
      ? [
          {
            id: 'actions',
            header: <span className="sr-only">操作</span>,
            width: wide ? 124 : 56,
            align: 'end',
            cell: (r) => <GenerateButton record={r} variant="ghost" size="sm" iconOnly={!wide} />,
          } satisfies Column<MinuteRecord>,
        ]
      : []),
  ]
}

function AddMinute({ onClose, onAdded }: { onClose: () => void; onAdded: (r: MinuteRecord) => void }) {
  const [url, setUrl] = useState('')
  const qc = useQueryClient()
  const toast = useToast()
  const add = useMutation({
    mutationFn: () => api.addMinute(url.trim()),
    onSuccess: (r) => {
      toast(r.status === 'done' ? '这条妙记已生成过纪要，不重复生成' : '已加入生成队列')
      qc.invalidateQueries({ queryKey: ['minutes'] })
      qc.invalidateQueries({ queryKey: ['stats'] })
      onClose()
      onAdded(r)
    },
  })
  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (url.trim()) add.mutate()
  }

  return (
    <Modal
      title="添加妙记"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            取消
          </Button>
          <Button variant="primary" type="submit" form="add-minute" busy={add.isPending} disabled={!url.trim()}>
            添加
          </Button>
        </>
      }
    >
      <form id="add-minute" onSubmit={onSubmit} className="space-y-2">
        <Input autoFocus value={url} onChange={(e) => setUrl(e.target.value)} placeholder="妙记链接或 token" aria-label="妙记链接或 token" spellCheck={false} />
        <p className="text-[12.5px] text-foreground/55">支持妙记链接或 token，添加后立即排队生成纪要，已生成过的不重复生成。</p>
        {add.isError && <p className="text-[13px] text-err">{add.error.message}</p>}
      </form>
    </Modal>
  )
}
