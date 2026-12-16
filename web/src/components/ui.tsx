import { Check, ChevronDown, ChevronUp, Clock, Minus, TriangleAlert, X } from 'lucide-react'
import { useState, type AnchorHTMLAttributes, type InputHTMLAttributes, type ReactNode, type TextareaHTMLAttributes } from 'react'
import { createPortal } from 'react-dom'
import { Button, buttonClass, inputClass, popShadow, Spinner, thinScroll, type ButtonSize, type ButtonVariant } from '@/components/prestigeui/settings-ui'
import { StatusBadge } from '@/components/prestigeui/table-ui'
import { cn } from '@/lib/utils'
import type { RecordStatus } from '../lib/api'
import { useLayer } from '../lib/layers'

// 文字标识：Tiro 标志加衬线斜体 tiro
export function Wordmark({ size = 'md' }: { size?: 'md' | 'lg' }) {
  const lg = size === 'lg'
  return (
    <span className={cn('inline-flex items-center select-none', lg ? 'gap-1.5' : 'gap-1')} aria-label="tiro">
      <img src="/logo.svg" alt="" className={lg ? 'size-[56px]' : 'size-[34px]'} draggable={false} />
      <span className={cn('font-serif leading-none tracking-tight italic', lg ? 'text-[44px]' : 'text-[26px]')}>tiro</span>
    </span>
  )
}

// 外链按钮：样式同 Button，新窗口打开
export function LinkButton({
  variant = 'secondary',
  size = 'md',
  className,
  children,
  ...rest
}: AnchorHTMLAttributes<HTMLAnchorElement> & { variant?: ButtonVariant; size?: ButtonSize }) {
  return (
    <a target="_blank" rel="noreferrer" className={buttonClass(variant, size, className)} {...rest}>
      <span className="inline-flex items-center gap-2">{children}</span>
    </a>
  )
}

export function Input({ className, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cn(inputClass(), className)} {...rest} />
}

export function Textarea({ className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cn(inputClass(), 'block h-auto py-2.5 leading-relaxed', thinScroll, className)} {...rest} />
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
  const stepperClass =
    'grid flex-1 cursor-pointer place-items-center text-foreground/45 transition-colors hover:bg-foreground/[0.06] hover:text-foreground disabled:pointer-events-none disabled:opacity-40'

  return (
    <div
      className={cn(
        'flex h-9 overflow-hidden rounded-[10px] border border-foreground/[0.12] bg-background transition-[border-color,box-shadow] duration-150 focus-within:border-foreground/40 focus-within:shadow-[0_0_0_3px_color-mix(in_oklab,var(--foreground)_10%,transparent)] hover:border-foreground/25 dark:bg-white/[0.02]',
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
        className="min-w-0 flex-1 bg-transparent px-3 text-[14px] tabular-nums outline-none"
        {...aria}
      />
      <div className="flex w-7 shrink-0 flex-col border-l border-foreground/[0.1]">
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
          className={cn(stepperClass, 'border-t border-foreground/[0.1]')}
        >
          <ChevronDown className="size-3" />
        </button>
      </div>
    </div>
  )
}

export function Field({ label, hint, children, htmlFor }: { label: string; hint?: ReactNode; children: ReactNode; htmlFor?: string }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="block text-[13px] font-medium">
        {label}
      </label>
      {children}
      {hint && <p className="text-[12.5px] leading-relaxed text-foreground/55">{hint}</p>}
    </div>
  )
}

export function Avatar({ src, name, size = 24 }: { src?: string; name: string; size?: number }) {
  const [failed, setFailed] = useState(false)
  const style = { width: size, height: size }
  if (!src || failed) {
    return (
      <span
        style={{ ...style, fontSize: Math.round(size * 0.42) }}
        className="inline-grid shrink-0 place-items-center rounded-full bg-foreground/[0.08] font-semibold text-foreground/70"
      >
        {name.slice(0, 1) || '?'}
      </span>
    )
  }
  return <img src={src} alt="" style={style} className="shrink-0 rounded-full bg-foreground/10 object-cover" onError={() => setFailed(true)} referrerPolicy="no-referrer" />
}

const recordStatus = {
  pending: { label: '排队中', tone: 'warning', icon: <Clock /> },
  processing: { label: '生成中', tone: 'info', icon: <Spinner className="size-3" /> },
  done: { label: '已生成', tone: 'success', icon: <Check strokeWidth={2.5} /> },
  failed: { label: '失败', tone: 'danger', icon: <TriangleAlert /> },
  skipped: { label: '已跳过', tone: 'neutral', icon: <Minus /> },
} as const

export function RecordStatusBadge({ status }: { status: RecordStatus }) {
  const s = recordStatus[status]
  return (
    <StatusBadge tone={s.tone} icon={s.icon}>
      {s.label}
    </StatusBadge>
  )
}

function CloseButton({ onClose }: { onClose: () => void }) {
  return (
    <button
      type="button"
      onClick={onClose}
      className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-[9px] text-foreground/50 transition-colors duration-150 hover:bg-foreground/[0.06] hover:text-foreground"
      aria-label="关闭"
    >
      <X className="size-4" />
    </button>
  )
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
  useLayer(onClose)
  return createPortal(
    // 弹窗里的点击不传给打开它的表格行
    <div className="fixed inset-0 z-[60] grid place-items-center p-4" onClick={(e) => e.stopPropagation()}>
      <div className="anim-fade absolute inset-0 bg-black/30 dark:bg-black/60" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={cn(
          'anim-rise relative flex max-h-[calc(100dvh-2rem)] w-full flex-col overflow-hidden rounded-[16px] bg-(--st-pop) [--background:var(--st-pop)]',
          popShadow,
          size === 'lg' ? 'max-w-[640px]' : 'max-w-md',
        )}
      >
        <div className="flex shrink-0 items-center justify-between pt-3.5 pr-3 pl-5">
          <h2 className="text-[15px] font-semibold tracking-[-0.01em]">{title}</h2>
          <CloseButton onClose={onClose} />
        </div>
        <div className={cn('min-h-0 overflow-y-auto px-5 pt-3 pb-5', thinScroll)}>{children}</div>
        {footer && <div className="flex shrink-0 items-center justify-end gap-2 border-t border-foreground/[0.07] bg-foreground/[0.02] px-5 py-3">{footer}</div>}
      </div>
    </div>,
    document.body,
  )
}

// 操作前的二次确认，打开时焦点在取消按钮上
export function ConfirmModal({
  title,
  confirmText,
  danger,
  busy,
  onConfirm,
  onClose,
  children,
}: {
  title: string
  confirmText: string
  danger?: boolean
  busy?: boolean
  onConfirm: () => void
  onClose: () => void
  children: ReactNode
}) {
  return (
    <Modal
      title={title}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} autoFocus>
            取消
          </Button>
          <Button variant={danger ? 'danger' : 'primary'} busy={busy} onClick={onConfirm}>
            {confirmText}
          </Button>
        </>
      }
    >
      <p className="text-[14px] leading-relaxed text-foreground/65">{children}</p>
    </Modal>
  )
}

export function Drawer({ title, subtitle, actions, onClose, children }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; onClose: () => void; children: ReactNode }) {
  useLayer(onClose)
  return createPortal(
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="anim-fade absolute inset-0 bg-black/30 dark:bg-black/60" onClick={onClose} />
      <aside role="dialog" aria-modal="true" className={cn('anim-drawer relative flex h-full w-full max-w-[680px] flex-col bg-background', popShadow)}>
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-foreground/[0.08] py-4 pr-4 pl-5 sm:pl-6">
          <div className="min-w-0">
            <h2 className="text-[16px] leading-snug font-semibold tracking-[-0.01em]">{title}</h2>
            {subtitle && <p className="mt-0.5 truncate text-[12.5px] text-foreground/50">{subtitle}</p>}
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {actions}
            <CloseButton onClose={onClose} />
          </div>
        </div>
        <div className={cn('min-h-0 flex-1 overflow-y-auto', thinScroll)}>{children}</div>
      </aside>
    </div>,
    document.body,
  )
}

export function ErrorLine({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const msg = error instanceof Error ? error.message : String(error)
  return (
    <div role="alert" className="flex items-center justify-between gap-3 rounded-[10px] bg-err/8 px-3.5 py-2.5 text-[13px] text-err">
      <span className="min-w-0 break-words">{msg}</span>
      {onRetry && (
        <Button size="sm" onClick={onRetry}>
          重试
        </Button>
      )}
    </div>
  )
}

export function PageHeader({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
      <div className="min-w-0">
        <h1 className="text-[22px] leading-7 font-semibold tracking-[-0.02em]">{title}</h1>
        {description && <p className="mt-1 text-[13.5px] text-foreground/55">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}
