import { FileText, LogOut, MessagesSquare, Settings, TriangleAlert, Users as UsersIcon } from 'lucide-react'
import { lazy, Suspense, useState, type ReactNode } from 'react'
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router'
import { DashboardCollapsibleShell, type SidebarNavItem } from '@/components/prestigeui/dashboard-ui'
import { Segmented, Spinner } from '@/components/prestigeui/settings-ui'
import { cn } from '@/lib/utils'
import type { AppState, User } from '../lib/api'
import { useLogout } from '../lib/logout'
import { useTheme, type ThemeMode } from '../lib/theme'
import { Minutes } from './Minutes'
import { SettingsPage } from './Settings'
import { Users } from './Users'

// 对话页含 Markdown 渲染，按需加载
const Chat = lazy(() => import('./Chat').then((m) => ({ default: m.Chat })))

const SIDEBAR_KEY = 'tiro-sidebar'

function readCollapsed() {
  try {
    return localStorage.getItem(SIDEBAR_KEY) === 'collapsed'
  } catch {
    return false
  }
}

const themeOptions: { value: ThemeMode; label: string }[] = [
  { value: 'system', label: '跟随系统' },
  { value: 'light', label: '浅色' },
  { value: 'dark', label: '深色' },
]

// 后台框架：侧边栏导航加内容区
export function Shell({ state, user }: { state: AppState; user: User }) {
  const admin = user.role === 'admin'
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const logout = useLogout()
  const { mode, setMode } = useTheme()
  const [collapsed, setCollapsed] = useState(readCollapsed)

  const onCollapsedChange = (next: boolean) => {
    setCollapsed(next)
    try {
      localStorage.setItem(SIDEBAR_KEY, next ? 'collapsed' : 'open')
    } catch {
      // 存储不可用时只在本次访问内生效
    }
  }

  const pages: SidebarNavItem[] = [
    { id: 'minutes', label: '纪要', icon: FileText, href: '/' },
    { id: 'chat', label: '对话', icon: MessagesSquare, href: '/chat' },
  ]
  const manage: SidebarNavItem[] = admin
    ? [
        { id: 'users', label: '成员', icon: UsersIcon, href: '/users' },
        { id: 'settings', label: '设置', icon: Settings, href: '/settings' },
      ]
    : []

  // 对话页撑满视口，消息区在页面内部滚动
  const chat = pathname === '/chat' || pathname.startsWith('/chat/')
  const active = chat ? 'chat' : (manage.find((item) => item.href === pathname)?.id ?? 'minutes')

  return (
    <DashboardCollapsibleShell
      mark={<img src="/logo.svg" alt="" className="size-7" draggable={false} />}
      name={<span className="font-serif text-[23px] leading-none font-normal tracking-tight italic">tiro</span>}
      groups={[{ id: 'pages', items: pages }]}
      footerItems={manage}
      active={active}
      onNavigate={(item) => item.href && navigate(item.href)}
      user={{ name: user.name, email: admin ? '管理员' : '成员', avatar: user.avatar_url }}
      accountItems={[{ id: 'logout', label: '退出登录', icon: LogOut, onSelect: () => logout.mutate() }]}
      accountExtra={<Segmented label="主题" value={mode} options={themeOptions} onChange={setMode} />}
      collapsed={collapsed}
      onCollapsedChange={onCollapsedChange}
    >
      <div className={cn('flex flex-col', chat ? 'h-full' : 'min-h-full')}>
        {user.auth_status === 'expired' && <Banner tone="err">飞书授权已失效，纪要暂不生成。退出登录后重新扫码即可恢复</Banner>}
        {state.stage === 'llm' && <Banner tone="warn">模型接口尚未配置，纪要暂不生成</Banner>}

        <main className={cn('flex-1', chat ? 'flex min-h-0' : 'mx-auto w-full max-w-[1280px] px-4 pt-6 pb-8 sm:px-6')}>
          <Routes>
            <Route path="/" element={<Minutes admin={admin} />} />
            <Route
              path="/chat/:id?"
              element={
                <Suspense fallback={<Spinner className="mx-auto mt-16 text-foreground/50" />}>
                  <Chat admin={admin} />
                </Suspense>
              }
            />
            {admin && <Route path="/users" element={<Users currentUserId={user.id} />} />}
            {admin && <Route path="/settings" element={<SettingsPage />} />}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
        {!chat && <footer className="mx-auto w-full max-w-[1280px] px-4 pb-5 text-xs text-foreground/45 tabular-nums sm:px-6">tiro {state.version}</footer>}
      </div>
    </DashboardCollapsibleShell>
  )
}

function Banner({ tone, children }: { tone: 'err' | 'warn'; children: ReactNode }) {
  return (
    <div className={cn('flex shrink-0 items-center gap-2 px-4 py-2.5 text-[13px] sm:px-6', tone === 'err' ? 'bg-err/8 text-err' : 'bg-warn/10 text-warn')}>
      <TriangleAlert className="size-4 shrink-0" />
      {children}
    </div>
  )
}
