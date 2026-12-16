import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Button, popShadow, ring, Select } from '@/components/prestigeui/settings-ui'
import { cn } from '@/lib/utils'

// 页码固定占 7 格：首页、末页与当前页附近的页码，其余用省略号代替，翻页时按钮位置不变
function pageSlots(page: number, pages: number): (number | 'before' | 'after')[] {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1)
  if (page <= 4) return [1, 2, 3, 4, 5, 'after', pages]
  if (page >= pages - 3) return [1, 'before', pages - 4, pages - 3, pages - 2, pages - 1, pages]
  return [1, 'before', page - 1, page, page + 1, 'after', pages]
}

// 分页条：列表超出视口时停在视口底部；窄屏只显示当前页与总页数
export function Pager({
  page,
  pages,
  total,
  onChange,
  pageSize,
  pageSizes,
  onPageSizeChange,
}: {
  page: number
  pages: number
  total: number
  onChange: (page: number) => void
  pageSize: number
  pageSizes: number[]
  onPageSizeChange: (size: number) => void
}) {
  // 记录数不超过最小的每页条数时不需要分页
  if (total <= pageSizes[0]) return <p className="mt-4 text-[13px] text-foreground/55 tabular-nums">共 {total} 条</p>

  const stepClass = 'min-h-11 px-4 sm:min-h-9 sm:px-3'

  return (
    <nav aria-label="分页" className={cn('sticky bottom-3 z-10 mt-4 flex items-center justify-between gap-4 rounded-[14px] bg-(--st-pop) p-2 text-[13.5px] text-foreground/65 sm:pl-4', popShadow)}>
      <div className={cn('items-center gap-3 text-[13px] whitespace-nowrap tabular-nums sm:flex', pages > 1 ? 'hidden' : 'flex w-full justify-between pl-2 sm:w-auto sm:pl-0')}>
        <span>共 {total} 条</span>
        <span className="flex items-center gap-2">
          每页
          <Select
            label="每页条数"
            value={String(pageSize)}
            options={pageSizes.map((size) => ({ value: String(size), label: String(size) }))}
            onChange={(size) => onPageSizeChange(Number(size))}
            minWidth={88}
            className="h-8 w-[72px] rounded-[9px] px-2.5 text-[13px]"
          />
        </span>
      </div>
      {pages > 1 && (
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
                  className={cn(
                    'h-9 min-w-9 cursor-pointer rounded-[9px] px-2 tabular-nums transition-colors duration-150',
                    slot === page ? 'bg-foreground font-medium text-background' : 'hover:bg-foreground/[0.06] hover:text-foreground',
                    ring,
                  )}
                >
                  {slot}
                </button>
              ) : (
                <span key={slot} aria-hidden className="w-9 text-center text-foreground/40 select-none">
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
      )}
    </nav>
  )
}
