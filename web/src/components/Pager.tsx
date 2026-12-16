import { ChevronLeft, ChevronRight } from 'lucide-react'
import { cx } from '../lib/ui'
import { Button } from './ui'

// 页码固定占 7 格：首页、末页与当前页附近的页码，其余用省略号代替，翻页时按钮位置不变
function pageSlots(page: number, pages: number): (number | 'before' | 'after')[] {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1)
  if (page <= 4) return [1, 2, 3, 4, 5, 'after', pages]
  if (page >= pages - 3) return [1, 'before', pages - 4, pages - 3, pages - 2, pages - 1, pages]
  return [1, 'before', page - 1, page, page + 1, 'after', pages]
}

// 分页条：列表超出视口时停在视口底部；窄屏只显示当前页与总页数
export function Pager({ page, pages, total, onChange }: { page: number; pages: number; total: number; onChange: (page: number) => void }) {
  if (pages <= 1) return <p className="mt-4 text-[13px] text-muted tabular-nums">共 {total} 条</p>

  const stepClass = 'min-h-11 px-4 sm:min-h-9 sm:px-3'

  return (
    <nav
      aria-label="分页"
      className="sticky bottom-3 z-10 mt-4 flex items-center justify-between gap-4 rounded-xl border border-line-strong bg-surface/90 p-2 text-sm text-muted shadow-(--shadow) backdrop-blur-md sm:pl-4"
    >
      <span className="hidden text-[13px] whitespace-nowrap tabular-nums sm:inline">共 {total} 条</span>
      <div className="flex w-full items-center justify-between gap-1 sm:w-auto">
        <Button variant="ghost" className={stepClass} disabled={page <= 1} onClick={() => onChange(page - 1)}>
          <ChevronLeft className="size-4" />
          上一页
        </Button>
        <span className="tabular-nums sm:hidden">
          {page} / {pages}
        </span>
        <div className="hidden items-center gap-1 sm:flex">
          {pageSlots(page, pages).map((slot) =>
            typeof slot === 'number' ? (
              <button
                key={slot}
                type="button"
                aria-label={`第 ${slot} 页`}
                aria-current={slot === page ? 'page' : undefined}
                onClick={() => onChange(slot)}
                className={cx(
                  'h-9 min-w-9 rounded-lg px-2 tabular-nums transition-colors duration-150',
                  slot === page ? 'bg-accent-soft font-medium text-accent shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--accent)_30%,transparent)]' : 'hover:bg-raised hover:text-text',
                )}
              >
                {slot}
              </button>
            ) : (
              <span key={slot} aria-hidden className="w-9 text-center text-faint select-none">
                …
              </span>
            ),
          )}
        </div>
        <Button variant="ghost" className={stepClass} disabled={page >= pages} onClick={() => onChange(page + 1)}>
          下一页
          <ChevronRight className="size-4" />
        </Button>
      </div>
    </nav>
  )
}
