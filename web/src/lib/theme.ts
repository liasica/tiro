import { useSyncExternalStore } from 'react'

// 主题模式：跟随系统或手动指定，手动指定时记在 localStorage
export type ThemeMode = 'system' | 'dark' | 'light'

const KEY = 'tiro-theme'
const media = window.matchMedia('(prefers-color-scheme: dark)')
const listeners = new Set<() => void>()

function readMode(): ThemeMode {
  try {
    const v = localStorage.getItem(KEY)
    if (v === 'dark' || v === 'light') return v
  } catch {
    // 存储不可用时按跟随系统处理
  }
  return 'system'
}

let mode = readMode()

const isDark = () => (mode === 'system' ? media.matches : mode === 'dark')

function apply() {
  document.documentElement.dataset.theme = isDark() ? 'dark' : 'light'
  for (const notify of listeners) notify()
}

media.addEventListener('change', apply)

function setMode(next: ThemeMode) {
  mode = next
  try {
    if (next === 'system') localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, next)
  } catch {
    // 存储不可用时只在本次访问内生效
  }
  apply()
}

function subscribe(notify: () => void) {
  listeners.add(notify)
  return () => listeners.delete(notify)
}

export function useTheme() {
  return {
    mode: useSyncExternalStore(subscribe, () => mode),
    dark: useSyncExternalStore(subscribe, isDark),
    setMode,
  }
}
