export const UPDATER_PUBLIC_KEY_FORMAT_ERROR =
  'ROUTEX_UPDATER_PUBLIC_KEY must contain the Tauri updater public key value, for example the base64 value after "Public key:"'

export function extractUpdaterPublicKey(value) {
  const candidates = String(value ?? '')
    .replace(/\\n/g, '\n')
    .split(/\r?\n/)
    .flatMap((line) => {
      const trimmed = line.trim().replace(/^['"]|['"]$/g, '')
      if (!trimmed || /comment/i.test(trimmed)) {
        return []
      }

      const labeled = trimmed.match(/^(?:public\s*key|routex_updater_public_key)\s*[:=]\s*(.+)$/i)
      const source = labeled ? labeled[1].trim() : trimmed
      return source.match(/[A-Za-z0-9+/=]{32,}/g) || []
    })

  return candidates.at(-1) || ''
}
