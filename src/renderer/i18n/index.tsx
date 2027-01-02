import React, { createContext, use, useEffect, useMemo, useState, type ReactNode } from 'react'
import dayjs from 'dayjs'
import 'dayjs/locale/zh-cn'
import { useAppConfigActions, useAppConfigSelector } from '@renderer/hooks/use-app-config'
import { zhCN, type TranslationDictionary } from './locales/zh-CN'

export type Locale = 'zh-CN' | 'en-US'
export type LanguagePreference = 'system' | Locale
export type TranslationKey = keyof TranslationDictionary

const DEFAULT_LOCALE: Locale = 'zh-CN'

const messages: Partial<Record<Locale, TranslationDictionary>> = {
  'zh-CN': zhCN
}
const pendingLocaleLoads: Partial<Record<Locale, Promise<TranslationDictionary>>> = {}
let dayjsEnglishLoaded = false

interface I18nContextValue {
  locale: Locale
  language: LanguagePreference
  setLanguage: (language: LanguagePreference) => Promise<void>
  t: (key: TranslationKey, values?: Record<string, string | number>) => string
}

const I18nContext = createContext<I18nContextValue | null>(null)
let activeLocale: Locale = DEFAULT_LOCALE

function resolveSystemLocale(): Locale {
  if (typeof navigator !== 'undefined' && navigator.language.toLowerCase().startsWith('en')) {
    return 'en-US'
  }

  return DEFAULT_LOCALE
}

function resolveLocale(language: LanguagePreference): Locale {
  return language === 'system' ? resolveSystemLocale() : language
}

function normalizeLanguage(language: unknown): LanguagePreference | undefined {
  return language === 'system' || language === 'zh-CN' || language === 'en-US'
    ? language
    : undefined
}

async function ensureLocaleLoaded(locale: Locale): Promise<TranslationDictionary> {
  const cached = messages[locale]
  if (cached) {
    return cached
  }

  if (locale === 'en-US') {
    if (!dayjsEnglishLoaded) {
      dayjsEnglishLoaded = true
      await import('dayjs/locale/en')
    }
    if (!pendingLocaleLoads['en-US']) {
      pendingLocaleLoads['en-US'] = import('./locales/en-US').then((mod) => {
        messages['en-US'] = mod.enUS
        return mod.enUS
      })
    }
    return pendingLocaleLoads['en-US']
  }

  return zhCN
}

function formatMessage(message: string, values?: Record<string, string | number>): string {
  if (!values) {
    return message
  }

  return message.replace(/\{(\w+)\}/g, (match, key: string) => {
    const value = values[key]
    return value === undefined ? match : String(value)
  })
}

export function translate(key: TranslationKey, values?: Record<string, string | number>): string {
  const dictionary = messages[activeLocale] || messages[DEFAULT_LOCALE] || zhCN
  return formatMessage(dictionary[key] || zhCN[key] || key, values)
}

export const I18nProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const configuredLanguageRaw = useAppConfigSelector((appConfig) => appConfig?.language)
  const { patchAppConfig } = useAppConfigActions()
  const [localLanguage, setLocalLanguage] = useState<LanguagePreference>('system')
  const [loadedRevision, setLoadedRevision] = useState(0)
  const configuredLanguage = normalizeLanguage(configuredLanguageRaw)
  const language = configuredLanguage || localLanguage
  const locale = resolveLocale(language)
  const dayjsLocale = locale === 'zh-CN' ? 'zh-cn' : 'en'
  activeLocale = locale
  if (messages[locale]) {
    dayjs.locale(dayjsLocale)
  }

  if (configuredLanguage && configuredLanguage !== localLanguage) {
    setLocalLanguage(configuredLanguage)
  }

  useEffect(() => {
    document.documentElement.lang = locale
    if (messages[locale]) {
      dayjs.locale(dayjsLocale)
      return
    }

    let cancelled = false
    void ensureLocaleLoaded(locale)
      .then(() => {
        if (cancelled) return
        dayjs.locale(dayjsLocale)
        setLoadedRevision((rev) => rev + 1)
      })
      .catch(() => {
        // Fallback to zh-CN dictionary already loaded.
      })

    return () => {
      cancelled = true
    }
  }, [dayjsLocale, locale])

  const value = useMemo<I18nContextValue>(() => {
    void loadedRevision
    return {
      locale,
      language,
      setLanguage: async (nextLanguage) => {
        const nextLocale = resolveLocale(nextLanguage)
        await ensureLocaleLoaded(nextLocale)
        await patchAppConfig({ language: nextLanguage })
        setLocalLanguage(nextLanguage)
        setLoadedRevision((rev) => rev + 1)
      },
      t: (key, values) => translate(key, values)
    }
  }, [language, loadedRevision, locale, patchAppConfig])

  return <I18nContext value={value}>{children}</I18nContext>
}

export function useI18n(): I18nContextValue {
  const context = use(I18nContext)
  if (!context) {
    throw new Error('useI18n must be used inside I18nProvider')
  }

  return context
}
