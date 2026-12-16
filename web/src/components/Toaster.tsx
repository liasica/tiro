import { AnimatePresence, motion } from 'motion/react'
import { CircleAlert, CircleCheck } from 'lucide-react'
import { useCallback, useRef, useState, type ReactNode } from 'react'
import { EASE, popShadow } from '@/components/prestigeui/settings-ui'
import { cn } from '@/lib/utils'
import { ToastContext, type ToastTone } from '../lib/toast'

interface Item {
  id: number
  message: string
  tone: ToastTone
}

export function Toaster({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Item[]>([])
  const seq = useRef(0)

  const push = useCallback((message: string, tone: ToastTone = 'ok') => {
    const id = ++seq.current
    setItems((list) => [...list.slice(-2), { id, message, tone }])
    window.setTimeout(() => setItems((list) => list.filter((i) => i.id !== id)), tone === 'err' ? 5000 : 2800)
  }, [])

  return (
    <ToastContext value={push}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-20 z-[1100] flex flex-col items-center gap-2 px-4" aria-live="polite">
        <AnimatePresence initial={false}>
          {items.map((t) => (
            <motion.div
              key={t.id}
              layout
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0, transition: { duration: 0.28, ease: EASE } }}
              exit={{ opacity: 0, transition: { duration: 0.14 } }}
              className={cn('pointer-events-auto flex max-w-md items-center gap-2 rounded-[12px] bg-(--st-pop) px-3.5 py-2.5 text-[13.5px]', popShadow)}
            >
              {t.tone === 'ok' ? <CircleCheck className="size-4 shrink-0 text-ok" /> : <CircleAlert className="size-4 shrink-0 text-err" />}
              <span className={cn('min-w-0 break-words', t.tone === 'err' && 'text-err')}>{t.message}</span>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastContext>
  )
}
