import type React from 'react'

/**
 * 为非原生 button 的可点击卡片容器提供标准 Enter / Space 键盘激活支持。
 */
export function handleKeyboardActivate(event: React.KeyboardEvent, action: () => void): void {
  if (event.target !== event.currentTarget) {
    return
  }
  if (event.key !== 'Enter' && event.key !== ' ') {
    return
  }
  event.preventDefault()
  action()
}
