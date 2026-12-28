// 国家/地区名称到国旗 emoji 的映射
const flagMap: Record<string, string> = {
  // 亚洲
  香港: '🇭🇰',
  HK: '🇭🇰',
  'Hong Kong': '🇭🇰',
  港: '🇭🇰',
  台湾: '🇹🇼',
  TW: '🇹🇼',
  Taiwan: '🇹🇼',
  台: '🇹🇼',
  日本: '🇯🇵',
  JP: '🇯🇵',
  Japan: '🇯🇵',
  日: '🇯🇵',
  韩国: '🇰🇷',
  KR: '🇰🇷',
  Korea: '🇰🇷',
  韩: '🇰🇷',
  新加坡: '🇸🇬',
  SG: '🇸🇬',
  Singapore: '🇸🇬',
  狮城: '🇸🇬',
  坡: '🇸🇬',
  马来西亚: '🇲🇾',
  MY: '🇲🇾',
  Malaysia: '🇲🇾',
  马来: '🇲🇾',
  泰国: '🇹🇭',
  TH: '🇹🇭',
  Thailand: '🇹🇭',
  泰: '🇹🇭',
  越南: '🇻🇳',
  VN: '🇻🇳',
  Vietnam: '🇻🇳',
  越: '🇻🇳',
  印度: '🇮🇳',
  IN: '🇮🇳',
  India: '🇮🇳',
  印: '🇮🇳',
  印尼: '🇮🇩',
  ID: '🇮🇩',
  Indonesia: '🇮🇩',
  菲律宾: '🇵🇭',
  PH: '🇵🇭',
  Philippines: '🇵🇭',
  菲: '🇵🇭',
  土耳其: '🇹🇷',
  TR: '🇹🇷',
  Turkey: '🇹🇷',
  土: '🇹🇷',
  以色列: '🇮🇱',
  IL: '🇮🇱',
  Israel: '🇮🇱',
  阿联酋: '🇦🇪',
  AE: '🇦🇪',
  UAE: '🇦🇪',
  Dubai: '🇦🇪',
  迪拜: '🇦🇪',
  沙特: '🇸🇦',
  SA: '🇸🇦',
  Saudi: '🇸🇦',
  巴基斯坦: '🇵🇰',
  PK: '🇵🇰',
  Pakistan: '🇵🇰',
  孟加拉: '🇧🇩',
  BD: '🇧🇩',
  Bangladesh: '🇧🇩',
  柬埔寨: '🇰🇭',
  KH: '🇰🇭',
  Cambodia: '🇰🇭',
  澳门: '🇲🇴',
  MO: '🇲🇴',
  Macau: '🇲🇴',
  澳: '🇲🇴',

  // 美洲
  美国: '🇺🇸',
  US: '🇺🇸',
  USA: '🇺🇸',
  'United States': '🇺🇸',
  美: '🇺🇸',
  加拿大: '🇨🇦',
  CA: '🇨🇦',
  Canada: '🇨🇦',
  加: '🇨🇦',
  巴西: '🇧🇷',
  BR: '🇧🇷',
  Brazil: '🇧🇷',
  阿根廷: '🇦🇷',
  AR: '🇦🇷',
  Argentina: '🇦🇷',
  墨西哥: '🇲🇽',
  MX: '🇲🇽',
  Mexico: '🇲🇽',
  智利: '🇨🇱',
  CL: '🇨🇱',
  Chile: '🇨🇱',
  哥伦比亚: '🇨🇴',
  CO: '🇨🇴',
  Colombia: '🇨🇴',
  秘鲁: '🇵🇪',
  PE: '🇵🇪',
  Peru: '🇵🇪',

  // 欧洲
  英国: '🇬🇧',
  UK: '🇬🇧',
  GB: '🇬🇧',
  GBR: '🇬🇧',
  'United Kingdom': '🇬🇧',
  英: '🇬🇧',
  德国: '🇩🇪',
  DE: '🇩🇪',
  Germany: '🇩🇪',
  德: '🇩🇪',
  法国: '🇫🇷',
  FR: '🇫🇷',
  France: '🇫🇷',
  法: '🇫🇷',
  荷兰: '🇳🇱',
  NL: '🇳🇱',
  Netherlands: '🇳🇱',
  荷: '🇳🇱',
  俄罗斯: '🇷🇺',
  RU: '🇷🇺',
  Russia: '🇷🇺',
  俄: '🇷🇺',
  意大利: '🇮🇹',
  IT: '🇮🇹',
  Italy: '🇮🇹',
  意: '🇮🇹',
  西班牙: '🇪🇸',
  ES: '🇪🇸',
  Spain: '🇪🇸',
  西: '🇪🇸',
  瑞士: '🇨🇭',
  CH: '🇨🇭',
  Switzerland: '🇨🇭',
  瑞典: '🇸🇪',
  SE: '🇸🇪',
  Sweden: '🇸🇪',
  挪威: '🇳🇴',
  NO: '🇳🇴',
  Norway: '🇳🇴',
  芬兰: '🇫🇮',
  FI: '🇫🇮',
  Finland: '🇫🇮',
  丹麦: '🇩🇰',
  DK: '🇩🇰',
  Denmark: '🇩🇰',
  波兰: '🇵🇱',
  PL: '🇵🇱',
  Poland: '🇵🇱',
  乌克兰: '🇺🇦',
  UA: '🇺🇦',
  Ukraine: '🇺🇦',
  奥地利: '🇦🇹',
  AT: '🇦🇹',
  Austria: '🇦🇹',
  比利时: '🇧🇪',
  BE: '🇧🇪',
  Belgium: '🇧🇪',
  爱尔兰: '🇮🇪',
  IE: '🇮🇪',
  Ireland: '🇮🇪',
  葡萄牙: '🇵🇹',
  PT: '🇵🇹',
  Portugal: '🇵🇹',
  希腊: '🇬🇷',
  GR: '🇬🇷',
  Greece: '🇬🇷',
  捷克: '🇨🇿',
  CZ: '🇨🇿',
  Czech: '🇨🇿',
  罗马尼亚: '🇷🇴',
  RO: '🇷🇴',
  Romania: '🇷🇴',
  匈牙利: '🇭🇺',
  HU: '🇭🇺',
  Hungary: '🇭🇺',
  保加利亚: '🇧🇬',
  BG: '🇧🇬',
  Bulgaria: '🇧🇬',
  卢森堡: '🇱🇺',
  LU: '🇱🇺',
  Luxembourg: '🇱🇺',
  冰岛: '🇮🇸',
  IS: '🇮🇸',
  Iceland: '🇮🇸',

  // 大洋洲
  澳大利亚: '🇦🇺',
  AU: '🇦🇺',
  Australia: '🇦🇺',
  澳洲: '🇦🇺',
  新西兰: '🇳🇿',
  NZ: '🇳🇿',
  'New Zealand': '🇳🇿',

  // 非洲
  南非: '🇿🇦',
  ZA: '🇿🇦',
  'South Africa': '🇿🇦',
  埃及: '🇪🇬',
  EG: '🇪🇬',
  Egypt: '🇪🇬',
  尼日利亚: '🇳🇬',
  NG: '🇳🇬',
  Nigeria: '🇳🇬',
  肯尼亚: '🇰🇪',
  KE: '🇰🇪',
  Kenya: '🇰🇪'
}

const FLAG_EMOJI_PATTERN = /\p{Regional_Indicator}{2}/u
const FLAG_EMOJI_GLOBAL_PATTERN = /\p{Regional_Indicator}{2}\uFE0F?/gu
const ASCII_PREFIX_BEFORE_CJK_PATTERN = /^[A-Za-z0-9\s\-_]+(?=[\u4e00-\u9fa5])/g
const TOKEN_PATTERN = /[A-Z0-9]+|[\u4E00-\u9FFF]+/g
const COMPACT_CODE_PATTERN = /^[A-Z0-9]{2,4}$/
const NORMALIZE_CACHE_LIMIT = 512

const sortedFlagEntries = Object.entries(flagMap).sort((a, b) => b[0].length - a[0].length)

const compactCodeMap = new Map<string, { flag: string; rank: number }>()
const textFlagEntries: Array<{ upperKey: string; flag: string }> = []

sortedFlagEntries.forEach(([key, flag], rank) => {
  const upperKey = key.toUpperCase()
  if (COMPACT_CODE_PATTERN.test(upperKey)) {
    if (!compactCodeMap.has(upperKey)) {
      compactCodeMap.set(upperKey, { flag, rank })
    }
  } else {
    textFlagEntries.push({ upperKey, flag })
  }
})

const normalizedNameCache = new Map<string, { label: string; flag: string }>()

function resolveFlagFromParts(name: string, strippedName: string): string {
  const embeddedFlag = name.match(FLAG_EMOJI_PATTERN)?.[0]
  if (embeddedFlag) return embeddedFlag

  if (!strippedName) return ''

  const upperName = strippedName.toUpperCase()
  const upperTokens = upperName.match(TOKEN_PATTERN)

  if (upperTokens) {
    let bestMatch: { flag: string; rank: number } | undefined
    for (const token of upperTokens) {
      const match = compactCodeMap.get(token)
      if (match && (!bestMatch || match.rank < bestMatch.rank)) {
        bestMatch = match
      }
    }
    if (bestMatch) return bestMatch.flag
  }

  for (const entry of textFlagEntries) {
    if (upperName.includes(entry.upperKey)) {
      return entry.flag
    }
  }

  return ''
}

function cleanStrippedName(strippedName: string): string {
  const cleaned = strippedName.replace(ASCII_PREFIX_BEFORE_CJK_PATTERN, '').trim()
  return cleaned || strippedName
}

/**
 * 根据节点名称获取国旗 emoji
 * @param name 节点名称
 * @returns 国旗 emoji，如果没有匹配则返回空字符串
 */
export function getFlag(name: string): string {
  const safeName = name || ''
  if (!safeName) return ''

  const cached = normalizedNameCache.get(safeName)
  if (cached) return cached.flag

  return resolveFlagFromParts(safeName, removeFlag(safeName))
}

export function normalizeNodeName(name: string): { label: string; flag: string } {
  const safeName = name || ''
  const cached = normalizedNameCache.get(safeName)
  if (cached) return cached

  const stripped = removeFlag(safeName)
  const result = {
    label: cleanStrippedName(stripped),
    flag: resolveFlagFromParts(safeName, stripped)
  }

  if (normalizedNameCache.size >= NORMALIZE_CACHE_LIMIT) {
    const oldestKey = normalizedNameCache.keys().next().value
    if (oldestKey !== undefined) {
      normalizedNameCache.delete(oldestKey)
    }
  }
  normalizedNameCache.set(safeName, result)
  return result
}

/**
 * 在节点名称前添加国旗
 * @param name 节点名称
 * @returns 带国旗的节点名称
 */
export function addFlag(name: string): string {
  const safeName = name || ''
  const baseName = removeFlag(safeName)
  const flag = resolveFlagFromParts(safeName, baseName)
  return flag ? `${flag} ${baseName}`.trim() : baseName
}

/**
 * 移除节点名称中的国旗 emoji
 * @param name 节点名称
 * @returns 不带国旗的节点名称
 */
export function removeFlag(name: string): string {
  return (name || '').replace(FLAG_EMOJI_GLOBAL_PATTERN, '').trim()
}

/**
 * 移除节点名称中冗余的英文代码前缀（如 HK香港 -> 香港, HKG香港02 -> 香港02）
 * @param name 节点名称
 * @returns 精简后的节点名称
 */
export function cleanNodeName(name: string): string {
  return cleanStrippedName(removeFlag(name))
}
