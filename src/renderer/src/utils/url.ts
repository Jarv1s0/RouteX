/**
 * 从 URL 或主机/路径文本中提取纯主机名（不含协议、路径与端口）。
 */
export function extractHostname(raw: string): string {
  const trimmed = raw.trim()
  if (!trimmed) return ''
  try {
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed)) {
      return new URL(trimmed).hostname
    }
  } catch {
    // 非标准 URL 时回退到文本分段提取
  }
  return trimmed.split('/')[0].split(':')[0].trim()
}
