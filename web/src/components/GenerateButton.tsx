import { useMutation, useQueryClient } from '@tanstack/react-query'
import { RotateCw } from 'lucide-react'
import { useState } from 'react'
import { Button, type ButtonSize, type ButtonVariant } from '@/components/prestigeui/settings-ui'
import { cn } from '@/lib/utils'
import type { MinuteRecord } from '../lib/api'
import { api } from '../lib/api'
import { useToast } from '../lib/toast'
import { generateLabel } from '../lib/ui'
import { ConfirmModal } from './ui'

// 生成纪要：失败与跳过的直接排队，已生成过的先确认再重新生成；iconOnly 时只显示图标
export function GenerateButton({ record: r, variant, size, iconOnly }: { record: MinuteRecord; variant?: ButtonVariant; size?: ButtonSize; iconOnly?: boolean }) {
  const qc = useQueryClient()
  const toast = useToast()
  const [confirming, setConfirming] = useState(false)
  const gen = useMutation({
    mutationFn: () => api.generate(r.id),
    onSuccess: () => {
      toast('已加入生成队列')
      qc.invalidateQueries({ queryKey: ['minute', r.id] })
      qc.invalidateQueries({ queryKey: ['minutes'] })
      qc.invalidateQueries({ queryKey: ['stats'] })
    },
    onError: (e) => toast(e.message, 'err'),
    onSettled: () => setConfirming(false),
  })
  const running = r.status === 'pending' || r.status === 'processing'
  const label = generateLabel(r.status)

  return (
    <>
      <Button
        variant={variant}
        size={size}
        disabled={running}
        busy={gen.isPending}
        onClick={() => (r.status === 'done' ? setConfirming(true) : gen.mutate())}
        aria-label={label}
        title={iconOnly ? label : undefined}
        className={cn(iconOnly && 'px-2')}
      >
        <RotateCw className={size === 'sm' ? 'size-3.5' : 'size-4'} />
        {!iconOnly && label}
      </Button>
      {confirming && (
        <ConfirmModal title="重新生成纪要" confirmText="重新生成" busy={gen.isPending} onConfirm={() => gen.mutate()} onClose={() => setConfirming(false)}>
          「<span className="text-foreground">{r.title || '未命名妙记'}</span>」已生成过纪要。重新生成会再次调用模型并新建一篇飞书文档，列表改为指向新文档，原文档保留在云空间。
        </ConfirmModal>
      )}
    </>
  )
}
