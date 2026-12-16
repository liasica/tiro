import { AnimatePresence, motion } from 'motion/react'
import { CalendarRange, X } from 'lucide-react'
import { useCallback, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Button, EASE, popShadow, ring, useAnchoredLayer, useDismiss, type ButtonSize } from '@/components/prestigeui/settings-ui'
import { cn } from '@/lib/utils'
import { rangeLabel } from '../lib/chat'
import { RangeFields } from './RangeFields'

// 时间段筛选：未设置时是虚线按钮，设置后显示日期并可直接清除；快捷项点击即生效，自选日期点确定生效
export function RangeFilter({
  label,
  start,
  end,
  onChange,
  size = 'md',
}: {
  label: string
  start: string
  end: string
  onChange: (start: string, end: string) => void
  size?: ButtonSize
}) {
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState({ start, end })
  const button = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const active = start !== '' || end !== ''
  const invalid = draft.start !== '' && draft.end !== '' && draft.start > draft.end

  const close = useCallback((refocus = true) => {
    setOpen(false)
    if (refocus) button.current?.focus({ preventScroll: true })
  }, [])
  useAnchoredLayer(open, () => button.current, () => panel.current, { width: 'auto' })
  useDismiss(open, [panel, button], () => close(false))

  const apply = (nextStart: string, nextEnd: string) => {
    onChange(nextStart, nextEnd)
    close()
  }

  return (
    <>
      <div
        className={cn(
          'inline-flex shrink-0 items-center rounded-[10px] transition-[box-shadow,background-color] duration-150',
          size === 'sm' ? 'h-8' : 'h-9',
          active
            ? 'bg-(--dash-panel) shadow-[inset_0_0_0_1px_rgba(0,0,0,0.12)] dark:bg-transparent dark:shadow-[inset_0_0_0_1px_rgba(255,255,255,0.14)]'
            : 'border border-dashed border-foreground/20 hover:border-foreground/35',
        )}
      >
        <button
          ref={button}
          type="button"
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => {
            setDraft({ start, end })
            setOpen((v) => !v)
          }}
          className={cn(
            'inline-flex h-full cursor-pointer items-center gap-1.5 rounded-[10px] text-[13.5px] font-medium whitespace-nowrap transition-colors duration-150',
            active ? 'pr-1 pl-3' : 'px-3 text-foreground/60 hover:text-foreground',
            ring,
          )}
        >
          <CalendarRange aria-hidden className="-ml-0.5 size-3.5" />
          {label}
          {active && (
            <>
              <span aria-hidden className="mx-0.5 h-4 w-px bg-foreground/[0.12]" />
              <span className="font-normal text-foreground/70 tabular-nums">{rangeLabel(start, end)}</span>
            </>
          )}
        </button>
        {active && (
          <button
            type="button"
            aria-label={`清除${label}`}
            title={`清除${label}`}
            onClick={() => onChange('', '')}
            className={cn(
              'mr-1 grid size-7 cursor-pointer place-items-center rounded-[8px] text-foreground/45 transition-colors duration-150 hover:bg-foreground/[0.06] hover:text-foreground',
              ring,
            )}
          >
            <X className="size-3.5" />
          </button>
        )}
      </div>
      {createPortal(
        <AnimatePresence>
          {open && (
            <motion.div
              ref={panel}
              role="dialog"
              aria-label={label}
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0, transition: { duration: 0.18, ease: EASE } }}
              exit={{ opacity: 0, transition: { duration: 0.1 } }}
              onKeyDown={(e) => {
                if (e.key !== 'Escape') return
                e.preventDefault()
                close()
              }}
              className={cn('fixed z-[1000] w-[min(380px,calc(100vw-16px))] overflow-hidden rounded-[14px] bg-(--st-pop) [--background:var(--st-pop)]', popShadow)}
            >
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  if (!invalid) apply(draft.start, draft.end)
                }}
              >
                <div className="p-4">
                  <RangeFields
                    start={draft.start}
                    end={draft.end}
                    onChange={(nextStart, nextEnd) => setDraft({ start: nextStart, end: nextEnd })}
                    onPreset={apply}
                    hint="包含开始与结束当天，留空表示不限"
                    error={invalid ? '开始日期不能晚于结束日期' : undefined}
                  />
                </div>
                <div className="flex justify-end gap-2 border-t border-foreground/[0.07] bg-foreground/[0.02] px-4 py-3">
                  <Button size="sm" variant="ghost" onClick={() => close()}>
                    取消
                  </Button>
                  <Button size="sm" variant="primary" type="submit" disabled={invalid}>
                    确定
                  </Button>
                </div>
              </form>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </>
  )
}
