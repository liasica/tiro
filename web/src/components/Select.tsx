import { Check, ChevronDown } from 'lucide-react'
import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { cx, inputClass } from '../lib/ui'

export interface SelectOption<T extends string> {
  value: T
  label: string
  // 跟在名称后面的辅助信息，例如模型所在的接口
  detail?: string
  disabled?: boolean
}

// 选项列表与视口边缘、触发按钮之间的间距
const VIEWPORT_MARGIN = 8
const POPOVER_GAP = 4
const POPOVER_MAX_HEIGHT = 288
const POPOVER_MIN_WIDTH = 160

// 下拉选择：选项列表渲染在 body 上，弹窗里不会被裁切；下方空间不够时向上展开
export function Select<T extends string>({
  value,
  options,
  onChange,
  id,
  size = 'md',
  align = 'start',
  placeholder = '请选择',
  className,
  ...aria
}: {
  value: T
  options: SelectOption<T>[]
  onChange: (value: T) => void
  id?: string
  size?: 'sm' | 'md'
  // 选项列表与触发按钮的哪一侧对齐
  align?: 'start' | 'end'
  placeholder?: string
  className?: string
  'aria-label'?: string
  title?: string
}) {
  const listId = useId()
  const trigger = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const [style, setStyle] = useState<CSSProperties>({})
  const current = options.find((o) => o.value === value)

  // 按触发按钮的位置摆放选项列表
  const place = () => {
    const rect = trigger.current?.getBoundingClientRect()
    if (!rect) return
    const below = window.innerHeight - rect.bottom - POPOVER_GAP - VIEWPORT_MARGIN
    const above = rect.top - POPOVER_GAP - VIEWPORT_MARGIN
    const up = below < Math.min(options.length * 36 + 8, POPOVER_MAX_HEIGHT) && above > below
    setStyle({
      position: 'fixed',
      minWidth: Math.max(rect.width, POPOVER_MIN_WIDTH),
      maxWidth: window.innerWidth - VIEWPORT_MARGIN * 2,
      maxHeight: Math.min(POPOVER_MAX_HEIGHT, Math.max(up ? above : below, 120)),
      ...(align === 'end' ? { right: Math.max(window.innerWidth - rect.right, VIEWPORT_MARGIN) } : { left: Math.max(rect.left, VIEWPORT_MARGIN) }),
      ...(up ? { bottom: window.innerHeight - rect.top + POPOVER_GAP } : { top: rect.bottom + POPOVER_GAP }),
    })
  }

  const enabledFrom = (start: number, step: 1 | -1) => {
    for (let i = start; i >= 0 && i < options.length; i += step) if (!options[i].disabled) return i
    return -1
  }

  const show = () => {
    place()
    const selected = options.findIndex((o) => o.value === value)
    setActive(selected >= 0 ? selected : enabledFrom(0, 1))
    setOpen(true)
  }

  const choose = (i: number) => {
    const option = options[i]
    if (!option || option.disabled) return
    if (option.value !== value) onChange(option.value)
    setOpen(false)
    trigger.current?.focus()
  }

  // 点在外面时收起；页面滚动或窗口尺寸变化时跟着触发按钮重新摆放
  useEffect(() => {
    if (!open) return
    const onPointer = (e: PointerEvent) => {
      const target = e.target as Node
      if (!trigger.current?.contains(target) && !list.current?.contains(target)) setOpen(false)
    }
    const onScroll = (e: Event) => {
      if (!list.current?.contains(e.target as Node)) place()
    }
    document.addEventListener('pointerdown', onPointer)
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', place)
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', place)
    }
  })

  // 键盘移动时让当前项保持可见
  useLayoutEffect(() => {
    if (open && active >= 0) list.current?.children[active]?.scrollIntoView({ block: 'nearest' })
  }, [open, active])

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (!open) {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) {
        e.preventDefault()
        show()
      }
      return
    }
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault()
        setActive((i) => enabledFrom(i + 1, 1) >= 0 ? enabledFrom(i + 1, 1) : i)
        break
      case 'ArrowUp':
        e.preventDefault()
        setActive((i) => enabledFrom(i - 1, -1) >= 0 ? enabledFrom(i - 1, -1) : i)
        break
      case 'Home':
        e.preventDefault()
        setActive(enabledFrom(0, 1))
        break
      case 'End':
        e.preventDefault()
        setActive(enabledFrom(options.length - 1, -1))
        break
      case 'Enter':
      case ' ':
        e.preventDefault()
        choose(active)
        break
      case 'Escape':
        // 只收起列表，不让外层弹窗跟着关闭
        e.preventDefault()
        e.stopPropagation()
        setOpen(false)
        break
      case 'Tab':
        setOpen(false)
        break
    }
  }

  return (
    <>
      <button
        ref={trigger}
        type="button"
        id={id}
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open && active >= 0 ? `${listId}-${active}` : undefined}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={onKeyDown}
        className={cx(
          inputClass,
          'flex min-w-0 items-center gap-2 text-left',
          size === 'sm' ? 'h-7 gap-1.5 px-2 text-[13px]' : 'h-9',
          open && 'border-accent shadow-[0_0_0_3px_var(--accent-soft)]',
          className,
        )}
        {...aria}
      >
        <span className="min-w-0 flex-1 truncate">
          {current ? (
            <>
              {current.label}
              {current.detail && <span className="ml-2 text-faint">{current.detail}</span>}
            </>
          ) : (
            <span className="text-faint">{placeholder}</span>
          )}
        </span>
        <ChevronDown className={cx('shrink-0 text-faint transition-transform duration-150', size === 'sm' ? 'size-3.5' : 'size-4', open && 'rotate-180')} />
      </button>
      {open &&
        createPortal(
          <ul
            ref={list}
            id={listId}
            role="listbox"
            style={style}
            className="anim-fade z-[60] w-max overflow-y-auto overscroll-contain rounded-lg border border-line-strong bg-surface p-1 shadow-(--shadow)"
          >
            {options.map((o, i) => {
              const selected = o.value === value
              return (
                <li
                  key={o.value}
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={selected}
                  aria-disabled={o.disabled || undefined}
                  onPointerEnter={() => !o.disabled && setActive(i)}
                  // 保持焦点在触发按钮上，键盘操作不中断
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => choose(i)}
                  className={cx(
                    'flex items-center gap-2 rounded-md py-1.5 pr-3 pl-2 text-sm',
                    o.disabled ? 'cursor-not-allowed opacity-40' : 'cursor-pointer',
                    i === active && !o.disabled && 'bg-raised',
                    selected ? 'text-text' : 'text-muted',
                  )}
                >
                  <Check className={cx('size-3.5 shrink-0 text-accent', !selected && 'invisible')} />
                  <span className="min-w-0 flex-1 truncate">{o.label}</span>
                  {o.detail && <span className="ml-3 max-w-[50%] shrink-0 truncate text-xs text-faint">{o.detail}</span>}
                </li>
              )
            })}
          </ul>,
          document.body,
        )}
    </>
  )
}
