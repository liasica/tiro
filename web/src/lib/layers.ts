import { useEffect, useRef } from 'react'

// 打开中的弹窗与抽屉，后打开的在最上层
const layers: symbol[] = []

// 弹窗与抽屉共用：Escape 只关闭最上层，打开期间锁定页面滚动
export function useLayer(onClose: () => void) {
  const close = useRef(onClose)
  useEffect(() => {
    close.current = onClose
  }, [onClose])

  useEffect(() => {
    const layer = Symbol('layer')
    layers.push(layer)
    const onKey = (e: KeyboardEvent) => {
      // 下拉列表等浮层自己处理 Escape 后会阻止默认行为
      if (e.key === 'Escape' && !e.defaultPrevented && layers.at(-1) === layer) close.current()
    }
    window.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      layers.splice(layers.indexOf(layer), 1)
      if (layers.length === 0) document.body.style.overflow = ''
    }
  }, [])
}
