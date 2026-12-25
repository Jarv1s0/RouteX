/**
 * 将文本写入系统剪贴板；当运行环境未提供 Clipboard API 时显式抛出 TypeError 以便调用方统一提示。
 */
export async function copyToClipboard(text: string): Promise<void> {
  if (!navigator.clipboard?.writeText) {
    throw new TypeError('Clipboard API unavailable')
  }

  await navigator.clipboard.writeText(text)
}
