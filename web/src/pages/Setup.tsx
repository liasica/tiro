import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Check, LogOut } from 'lucide-react'
import { useCallback, useState, type FormEvent, type ReactNode } from 'react'
import { panelSurface } from '@/components/prestigeui/dashboard-ui'
import { Button } from '@/components/prestigeui/settings-ui'
import { ThemeToggle } from '@/components/prestigeui/theme-toggle'
import { cn } from '@/lib/utils'
import { LlmForm } from '../components/LlmForm'
import { QrFlow } from '../components/QrFlow'
import { Field, Input, Wordmark } from '../components/ui'
import type { AppState } from '../lib/api'
import { api } from '../lib/api'
import { useLogout } from '../lib/logout'
import { useTheme } from '../lib/theme'

const steps = ['创建飞书应用', '授权账号', '配置模型接口']

// 初始化向导：stage 决定当前步骤
export function Setup({ state }: { state: AppState }) {
  const step = state.stage === 'app' ? 0 : state.stage === 'auth' ? 1 : 2
  const qc = useQueryClient()
  const refresh = useCallback(() => qc.invalidateQueries({ queryKey: ['state'] }), [qc])

  return (
    <StageFrame
      version={state.version}
      right={state.user ? <LogoutButton /> : null}
    >
      <ol className="mb-9 flex items-center justify-center gap-2 text-[13px] whitespace-nowrap">
        {steps.map((label, i) => (
          <li key={label} className="flex items-center gap-2">
            {i > 0 && <span className={cn('h-px w-6', i <= step ? 'bg-foreground/50' : 'bg-foreground/[0.14]')} />}
            <span className={cn('flex items-center gap-2', i === step ? 'text-foreground' : i < step ? 'text-foreground/65' : 'text-foreground/50')}>
              <span
                className={cn(
                  'grid size-6 place-items-center rounded-full border text-xs tabular-nums',
                  i < step && 'border-transparent bg-foreground/[0.08]',
                  i === step && 'border-foreground bg-foreground text-background',
                  i > step && 'border-foreground/[0.14]',
                )}
              >
                {i < step ? <Check className="size-3.5" strokeWidth={2.5} /> : i + 1}
              </span>
              <span className={cn(i !== step && 'hidden sm:inline')}>{label}</span>
            </span>
          </li>
        ))}
      </ol>

      <div key={step} className="anim-rise">
        {step === 0 && <AppStep onDone={refresh} />}
        {step === 1 && (
          <StepBody title="授权飞书账号" desc="使用飞书扫码授权。第一个授权的账号成为管理员。" meta={state.app_id ? `App ID ${state.app_id}` : undefined}>
            <QrFlow begin={api.beginAuthFlow} onSuccess={refresh} successText="已授权" />
          </StepBody>
        )}
        {step === 2 && (
          <StepBody title="配置模型接口" desc="纪要由 OpenAI 格式接口生成。保存后进入后台。">
            <div className="mx-auto w-full max-w-sm text-left">
              <LlmForm submitText="保存并进入后台" onSaved={refresh} />
            </div>
          </StepBody>
        )}
      </div>
    </StageFrame>
  )
}

function AppStep({ onDone }: { onDone: () => void }) {
  const [manual, setManual] = useState(false)

  if (manual) {
    return (
      <StepBody title="填写已有应用" desc="应用需开启机器人能力，并开通妙记搜索与读取、创建云文档与文件夹、以应用身份发消息的权限。">
        <ManualAppForm onDone={onDone} onBack={() => setManual(false)} />
      </StepBody>
    )
  }

  return (
    <StepBody title="创建飞书应用" desc="使用飞书扫码，按提示创建应用。创建完成后自动进入下一步。">
      <QrFlow begin={api.beginAppFlow} onSuccess={onDone} successText="应用已创建" />
      <button type="button" onClick={() => setManual(true)} className="mt-6 cursor-pointer text-[13px] text-foreground/65 transition-colors hover:text-foreground">
        手动填写已有应用
      </button>
    </StepBody>
  )
}

function ManualAppForm({ onDone, onBack }: { onDone: () => void; onBack: () => void }) {
  const [appId, setAppId] = useState('')
  const [secret, setSecret] = useState('')
  const save = useMutation({ mutationFn: () => api.manualApp(appId.trim(), secret.trim()), onSuccess: onDone })

  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (appId.trim() && secret.trim()) save.mutate()
  }

  return (
    <form onSubmit={onSubmit} className="mx-auto w-full max-w-sm space-y-4 text-left">
      <Field label="App ID" htmlFor="app-id">
        <Input id="app-id" value={appId} onChange={(e) => setAppId(e.target.value)} placeholder="cli_…" autoComplete="off" spellCheck={false} />
      </Field>
      <Field label="App Secret" htmlFor="app-secret">
        <Input id="app-secret" type="password" value={secret} onChange={(e) => setSecret(e.target.value)} autoComplete="new-password" spellCheck={false} />
      </Field>
      {save.isError && <p className="text-[13px] text-err">{save.error.message}</p>}
      <div className="flex gap-2 pt-1">
        <Button variant="primary" type="submit" busy={save.isPending} disabled={!appId.trim() || !secret.trim()}>
          保存并继续
        </Button>
        <Button variant="ghost" onClick={onBack}>
          返回扫码创建
        </Button>
      </div>
    </form>
  )
}

function StepBody({ title, desc, meta, children }: { title: string; desc: string; meta?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col items-center text-center">
      <h1 className="text-[22px] font-semibold tracking-tight">{title}</h1>
      <p className="mt-2 max-w-md text-sm text-balance text-foreground/65">{desc}</p>
      {meta && <p className="mt-1 text-xs text-foreground/50 tabular-nums">{meta}</p>}
      <div className="mt-8 flex w-full flex-col items-center">{children}</div>
    </div>
  )
}

function LogoutButton() {
  const logout = useLogout()
  return (
    <Button variant="ghost" onClick={() => logout.mutate()} busy={logout.isPending}>
      <LogOut className="size-4" />
      退出登录
    </Button>
  )
}

// 全屏居中的外框：初始化向导与登录页共用
export function StageFrame({ children, version, right }: { children: ReactNode; version?: string; right?: ReactNode }) {
  const { dark, setMode } = useTheme()
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex h-14 items-center justify-between px-4 sm:px-6">
        <Wordmark />
        <div className="flex items-center gap-2">
          {right}
          <ThemeToggle theme={dark ? 'dark' : 'light'} onThemeChange={setMode} />
        </div>
      </header>
      <main className="flex flex-1 flex-col items-center justify-center px-4 py-10">
        <div className={cn('w-full max-w-lg px-5 py-9 sm:px-10', panelSurface, 'rounded-[20px]')}>{children}</div>
      </main>
      {version && <footer className="pb-5 text-center text-xs text-foreground/50 tabular-nums">tiro {version}</footer>}
    </div>
  )
}
