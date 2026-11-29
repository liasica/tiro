import { Check, ChevronDown, ChevronUp, Loader2, X } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, type AnchorHTMLAttributes, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type TextareaHTMLAttributes } from 'react'
import { createPortal } from 'react-dom'
import type { RecordStatus } from '../lib/api'
import { buttonClass, cx, inputClass, statusMeta, type ButtonVariant } from '../lib/ui'

// 文字标识：Tiro 标志加衬线斜体 tiro
export function Wordmark({ size = 'md' }: { size?: 'md' | 'lg' }) {
  const lg = size === 'lg'
  return (
    <span className={cx('inline-flex items-center select-none', lg ? 'gap-1.5' : 'gap-1')} aria-label="tiro">
      <img src="/logo.svg" alt="" className={lg ? 'size-[56px]' : 'size-[34px]'} draggable={false} />
      <span className={cx('font-serif italic leading-none tracking-tight text-text', lg ? 'text-[44px]' : 'text-[26px]')}>tiro</span>
    </span>
  )
}

export function Button({
  variant = 'secondary',
  size = 'md',
  loading,
  className,
  children,
  disabled,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: 'sm' | 'md'; loading?: boolean }) {
  return (
    <button
      type="button"
      disabled={disabled || loading}
      className={buttonClass(variant, size, className)}
      {...rest}
    >
      {loading && <Loader2 className="size-3.5 animate-spin" />}
      {children}
    </button>
  )
}

// 外链按钮：样式同 Button，新窗口打开
export function LinkButton({
  variant = 'secondary',
  size = 'md',
  className,
  ...rest
}: AnchorHTMLAttributes<HTMLAnchorElement> & { variant?: ButtonVariant; size?: 'sm' | 'md' }) {
  return <a target="_blank" rel="noreferrer" className={buttonClass(variant, size, className)} {...rest} />
}

export function Input({ className, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cx(inputClass, 'h-9', className)} {...rest} />
}

// 非负整数输入框：只接受数字，右侧增减按钮与上下方向键按 step 调整，并限制在 min 与 max 之间
export function NumberInput({
  value,
  onChange,
  min,
  max,
  step = 1,
  id,
  className,
  ...aria
}: {
  value: string
  onChange: (value: string) => void
  min?: number
  max?: number
  step?: number
  id?: string
  className?: string
  'aria-label'?: string
}) {
  const current = value.trim() === '' ? NaN : Number(value)
  const clamp = (n: number) => Math.min(max ?? Infinity, Math.max(min ?? 0, n))
  const nudge = (direction: 1 | -1) => onChange(String(clamp(Number.isFinite(current) ? current + direction * step : (min ?? 0))))
  const stepperClass = 'grid flex-1 place-items-center text-faint transition-colors hover:bg-raised hover:text-text disabled:pointer-events-none disabled:opacity-40'

  return (
    <div
      className={cx(
        'flex h-9 overflow-hidden rounded-lg border border-line-strong bg-surface transition-[border-color,box-shadow] duration-150 focus-within:border-accent focus-within:shadow-[0_0_0_3px_var(--accent-soft)]',
        className,
      )}
    >
      <input
        id={id}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, ''))}
        onKeyDown={(e) => {
          if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
          e.preventDefault()
          nudge(e.key === 'ArrowUp' ? 1 : -1)
        }}
        className="min-w-0 flex-1 bg-transparent px-3 text-sm text-text tabular-nums outline-none placeholder:text-faint"
        {...aria}
      />
      <div className="flex w-6 shrink-0 flex-col border-l border-line-strong">
        {/* 点按钮时焦点留在输入框里 */}
        <button type="button" tabIndex={-1} aria-label="增加" onMouseDown={(e) => e.preventDefault()} onClick={() => nudge(1)} disabled={max !== undefined && current >= max} className={stepperClass}>
          <ChevronUp className="size-3" />
        </button>
        <button
          type="button"
          tabIndex={-1}
          aria-label="减少"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => nudge(-1)}
          disabled={current <= (min ?? 0)}
          className={cx(stepperClass, 'border-t border-line-strong')}
        >
          <ChevronDown className="size-3" />
        </button>
      </div>
    </div>
  )
}

export function Textarea({ className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cx(inputClass, 'block py-2.5 leading-relaxed', className)} {...rest} />
}

export function Field({ label, hint, children, htmlFor }: { label: string; hint?: ReactNode; children: ReactNode; htmlFor?: string }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="block text-[13px] font-medium text-muted">
        {label}
      </label>
      {children}
      {hint && <p className="text-xs leading-relaxed text-faint">{hint}</p>}
    </div>
  )
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cx('size-4 animate-spin text-faint', className)} />
}

export function Avatar({ src, name, size = 24 }: { src?: string; name: string; size?: number }) {
  const [failed, setFailed] = useState(false)
  const style = { width: size, height: size }
  if (!src || failed) {
    return (
      <span
        style={{ ...style, fontSize: Math.round(size * 0.44) }}
        className="inline-grid shrink-0 place-items-center rounded-full bg-accent-soft font-medium text-accent"
      >
        {name.slice(0, 1) || '?'}
      </span>
    )
  }
  return (
    <img
      src={src}
      alt=""
      style={style}
      className="shrink-0 rounded-full object-cover ring-1 ring-line"
      onError={() => setFailed(true)}
      referrerPolicy="no-referrer"
    />
  )
}

export function StatusBadge({ status }: { status: RecordStatus }) {
  const m = statusMeta[status]
  return (
    <span className={cx('inline-flex items-center gap-1.5 text-[13px] whitespace-nowrap', m.tone)}>
      <span className={cx('size-1.5 rounded-full bg-current', m.live && 'pulse-dot')} />
      {m.label}
    </span>
  )
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  className,
}: {
  value: T
  options: { value: T; label: string }[]
  onChange: (v: T) => void
  className?: string
}) {
  const track = useRef<HTMLDivElement>(null)
  const [pill, setPill] = useState<{ left: number; width: number } | null>(null)
  const selected = options.findIndex((o) => o.value === value)

  // 选中项的底色是一块随选择滑动的色块，按选中按钮的位置摆放；字体加载或容器尺寸变化时重新量
  useLayoutEffect(() => {
    const el = track.current
    if (!el) return
    const measure = () => {
      const button = el.querySelectorAll<HTMLButtonElement>('[role=tab]')[selected]
      setPill(button ? { left: button.offsetLeft, width: button.offsetWidth } : null)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [selected, options.length])

  return (
    <div ref={track} className={cx('relative inline-flex h-9 rounded-lg border border-line-strong bg-surface p-0.5', className)} role="tablist">
      {pill && (
        <span
          aria-hidden
          style={{ left: pill.left, width: pill.width }}
          className="absolute inset-y-0.5 rounded-md bg-accent-soft shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--accent)_30%,transparent)] transition-[left,width] duration-200 ease-[cubic-bezier(0.2,0.8,0.2,1)] motion-reduce:transition-none"
        />
      )}
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="tab"
          aria-selected={value === o.value}
          onClick={() => onChange(o.value)}
          className={cx(
            'relative h-full rounded-md px-3 text-sm whitespace-nowrap transition-colors duration-150 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent',
            value === o.value ? 'text-accent' : 'text-muted hover:text-text',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Switch({ checked, onChange, disabled, label }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cx(
        'inline-flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-45',
        checked ? 'bg-accent hover:bg-accent-strong' : 'bg-line-strong hover:bg-faint/50',
      )}
    >
      <span
        className={cx(
          'size-5 rounded-full bg-white shadow-[0_1px_2px_rgb(0_0_0/0.18),0_2px_6px_rgb(0_0_0/0.12)] transition-transform duration-200 ease-[cubic-bezier(0.2,0.8,0.2,1)] motion-reduce:transition-none',
          checked ? 'translate-x-5' : 'translate-x-0',
        )}
      />
    </button>
  )
}

// 复选框：透明的原生输入框叠在方框上，放进 label 里点整行即可切换，键盘与读屏照常可用
export function Checkbox({ checked, onChange, disabled, className }: { checked: boolean; onChange: () => void; disabled?: boolean; className?: string }) {
  return (
    <span className={cx('relative inline-grid size-4 shrink-0', className)}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={onChange} className="peer absolute inset-0 m-0 cursor-[inherit] opacity-0" />
      <span
        aria-hidden
        className={cx(
          'grid size-4 place-items-center rounded-[5px] border transition-[background-color,border-color,box-shadow] duration-150 peer-focus-visible:shadow-[0_0_0_3px_var(--accent-soft)]',
          checked ? 'border-accent bg-accent text-on-accent' : 'border-line-strong bg-surface peer-hover:border-accent/60 peer-focus-visible:border-accent',
        )}
      >
        <Check strokeWidth={3} className={cx('size-3', !checked && 'invisible')} />
      </span>
    </span>
  )
}

function useEscape(onClose: () => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
    }
  }, [onClose])
}

// size 为 lg 时宽约 640px；内容超出视口高度时正文区域滚动
export function Modal({
  title,
  onClose,
  children,
  footer,
  size = 'md',
}: {
  title: string
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
  size?: 'md' | 'lg'
}) {
  useEscape(onClose)
  return createPortal(
    <div className="fixed inset-0 z-50 grid place-items-center p-4">
      <div className="anim-fade absolute inset-0 bg-black/50 backdrop-blur-[2px]" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={cx(
          'anim-rise relative flex max-h-[calc(100dvh-2rem)] w-full flex-col rounded-xl border border-line-strong bg-surface shadow-(--shadow)',
          size === 'lg' ? 'max-w-[640px]' : 'max-w-md',
        )}
      >
        <div className="flex shrink-0 items-center justify-between px-5 pt-4">
          <h2 className="text-[15px] font-semibold">{title}</h2>
          <button type="button" onClick={onClose} className="rounded-md p-1 text-faint hover:bg-raised hover:text-text" aria-label="关闭">
            <X className="size-4" />
          </button>
        </div>
        <div className="min-h-0 overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="flex shrink-0 justify-end gap-2 border-t border-line px-5 py-3">{footer}</div>}
      </div>
    </div>,
    document.body,
  )
}

export function Drawer({ label, onClose, children }: { label: string; onClose: () => void; children: ReactNode }) {
  useEscape(onClose)
  return createPortal(
    <div className="fixed inset-0 z-40 flex justify-end">
      <div className="anim-fade absolute inset-0 bg-black/40" onClick={onClose} />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={label}
        className="anim-drawer relative flex h-full w-full max-w-[680px] flex-col border-l border-line-strong bg-bg shadow-(--shadow)"
      >
        {children}
      </aside>
    </div>,
    document.body,
  )
}

export function ErrorLine({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const msg = error instanceof Error ? error.message : String(error)
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border border-err/30 bg-err/8 px-3.5 py-2.5 text-[13px] text-err">
      <span>{msg}</span>
      {onRetry && (
        <Button size="sm" variant="ghost" onClick={onRetry}>
          重试
        </Button>
      )}
    </div>
  )
}

export function PageHeader({ title, actions }: { title: string; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <h1 className="text-[22px] font-semibold tracking-tight">{title}</h1>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}
