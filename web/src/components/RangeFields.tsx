import { useId, useState } from 'react'
import { Button } from '@/components/prestigeui/settings-ui'
import { cn } from '@/lib/utils'
import { rangePresets } from '../lib/chat'
import { Field, Input } from './ui'

// 日期区间：快捷项加开始、结束日期，error 不为空时代替 hint 显示
export function RangeFields({
  start,
  end,
  onChange,
  onPreset,
  hint,
  error,
}: {
  start: string
  end: string
  onChange: (start: string, end: string) => void
  onPreset: (start: string, end: string) => void
  hint: string
  error?: string
}) {
  const id = useId()
  const [presets] = useState(rangePresets)

  return (
    <div>
      <div className="flex flex-wrap gap-1.5">
        {presets.map((p) => (
          <Button key={p.label} size="sm" variant={p.start === start && p.end === end ? 'primary' : 'secondary'} onClick={() => onPreset(p.start, p.end)}>
            {p.label}
          </Button>
        ))}
      </div>
      <div className="mt-4 grid grid-cols-2 gap-3">
        <Field label="开始日期" htmlFor={`${id}-start`}>
          <Input id={`${id}-start`} type="date" value={start} max={end || undefined} onChange={(e) => onChange(e.target.value, end)} className="min-w-0" />
        </Field>
        <Field label="结束日期" htmlFor={`${id}-end`}>
          <Input id={`${id}-end`} type="date" value={end} min={start || undefined} onChange={(e) => onChange(start, e.target.value)} className="min-w-0" />
        </Field>
      </div>
      <p className={cn('mt-2 text-[12.5px]', error ? 'text-err' : 'text-foreground/55')}>{error || hint}</p>
    </div>
  )
}
