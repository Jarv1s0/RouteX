import { useEffect, useMemo, useRef, useState } from 'react'
import {
  isDnsEditorValuesValid,
  type DnsEditorValues
} from '@renderer/utils/dns-form-schema'

import { useAppConfig } from '@renderer/hooks/use-app-config'
import { useControledMihomoConfig } from '@renderer/hooks/use-controled-mihomo-config'
import { useI18n } from '@renderer/i18n'
import { applyConfigChange } from '@renderer/utils/core-restart'
import { notifyError } from '@renderer/utils/notify'
import { getDefaultDnsConfig } from '@shared/defaults/runtime'

export type { DnsEditorValues }

function areDnsValuesEqual(left: DnsEditorValues, right: DnsEditorValues): boolean {
  for (const key of Object.keys(left) as (keyof DnsEditorValues)[]) {
    if (Object.is(left[key], right[key])) continue
    if (JSON.stringify(left[key]) !== JSON.stringify(right[key])) {
      return false
    }
  }
  return true
}

function replaceRecord<T>(
  previous: Record<string, T> | undefined,
  next: Record<string, T>
): Record<string, T | null> {
  return {
    ...Object.fromEntries(
      Object.keys(previous || {})
        .filter((key) => !(key in next))
        .map((key) => [key, null])
    ),
    ...next
  }
}

export interface DnsSettingsEditorState {
  values: DnsEditorValues
  saving: boolean
  changed: boolean
  saveDisabled: boolean
  save: () => Promise<void>
  setValues: (next: DnsEditorValues) => void
  fakeIPRangeError: string | null
  fakeIPRange6Error: string | null
  setFakeIPRangeError: React.Dispatch<React.SetStateAction<string | null>>
  setFakeIPRange6Error: React.Dispatch<React.SetStateAction<string | null>>
  setAdvancedDnsError: React.Dispatch<React.SetStateAction<boolean>>
}

function buildInitialValues(
  appConfig: AppConfig | undefined,
  controledMihomoConfig: Partial<MihomoConfig> | undefined
): DnsEditorValues {
  const { hosts = [], controlDns = true } = appConfig || {}
  const { dns } = controledMihomoConfig || {}
  const defaultDns = getDefaultDnsConfig()
  const {
    listen = '',
    ipv6 = defaultDns.ipv6 ?? false,
    'ipv6-timeout': ipv6Timeout,
    'prefer-h3': preferH3 = false,
    'fake-ip-range': fakeIPRange = defaultDns['fake-ip-range'] ?? '198.18.0.1/16',
    'fake-ip-range6': fakeIPRange6 = '',
    'fake-ip-filter': fakeIPFilter = defaultDns['fake-ip-filter'] ?? [],
    'fake-ip-filter-mode': fakeIPFilterMode = 'blacklist',
    'enhanced-mode': enhancedMode = defaultDns['enhanced-mode'] ?? 'fake-ip',
    'use-hosts': useHosts = defaultDns['use-hosts'] ?? false,
    'use-system-hosts': useSystemHosts = defaultDns['use-system-hosts'] ?? false,
    'respect-rules': respectRules = defaultDns['respect-rules'] ?? false,
    'default-nameserver': defaultNameserver = defaultDns['default-nameserver'] ?? [],
    nameserver = defaultDns.nameserver ?? [],
    fallback = [],
    'fallback-filter': fallbackFilter = {},
    'proxy-server-nameserver': proxyServerNameserver = defaultDns['proxy-server-nameserver'] ?? [],
    'direct-nameserver': directNameserver = defaultDns['direct-nameserver'] ?? [],
    'direct-nameserver-follow-policy': directNameserverFollowPolicy = false,
    'nameserver-policy': nameserverPolicy = {},
    'cache-algorithm': cacheAlgorithm = ''
  } = dns || {}

  return {
    listen,
    ipv6,
    ipv6Timeout: typeof ipv6Timeout === 'number' ? String(ipv6Timeout) : '',
    preferH3,
    useHosts,
    enhancedMode,
    fakeIPRange,
    fakeIPRange6,
    fakeIPFilter,
    fakeIPFilterMode,
    useSystemHosts,
    respectRules,
    defaultNameserver,
    nameserver,
    fallback,
    fallbackFilter,
    proxyServerNameserver,
    directNameserver,
    directNameserverFollowPolicy,
    nameserverPolicy,
    cacheAlgorithm,
    hosts,
    controlDns
  }
}

export function useDnsSettingsEditor(): DnsSettingsEditorState {
  const { t } = useI18n()
  const { controledMihomoConfig } = useControledMihomoConfig()
  const { appConfig } = useAppConfig()

  const initialValues = useMemo(
    () => buildInitialValues(appConfig, controledMihomoConfig),
    [appConfig, controledMihomoConfig]
  )

  const [baseline, setBaseline] = useState<DnsEditorValues>(initialValues)
  const [valuesState, setValuesState] = useState<DnsEditorValues>(initialValues)
  const [saving, setSaving] = useState(false)
  const savingRef = useRef(false)
  const [fakeIPRangeError, setFakeIPRangeError] = useState<string | null>(null)
  const [fakeIPRange6Error, setFakeIPRange6Error] = useState<string | null>(null)
  const [advancedDnsError, setAdvancedDnsError] = useState(false)

  const changed = useMemo(() => !areDnsValuesEqual(valuesState, baseline), [valuesState, baseline])
  const isValid = useMemo(() => isDnsEditorValuesValid(valuesState), [valuesState])

  useEffect(() => {
    // Background refreshes must never replace an unsaved draft.
    if (!changed && !savingRef.current) {
      setBaseline(initialValues)
      setValuesState(initialValues)
      setFakeIPRangeError(null)
      setFakeIPRange6Error(null)
      setAdvancedDnsError(false)
    }
  }, [initialValues, changed])

  const setValues = (next: DnsEditorValues): void => {
    if (savingRef.current) return
    setValuesState(next)
  }

  const saveDisabled = saving || !isValid || (valuesState.controlDns && advancedDnsError)

  const submit = async (draft: DnsEditorValues): Promise<void> => {
    if (!draft.controlDns) {
      await applyConfigChange({ app: { controlDns: false }, core: {} })
      setBaseline(draft)
      return
    }

    const hostsObject =
      draft.useHosts && draft.hosts && draft.hosts.length > 0
        ? Object.fromEntries(draft.hosts.map(({ domain, value }) => [domain, value]))
        : undefined

    await applyConfigChange({
      app: { hosts: draft.hosts, controlDns: draft.controlDns },
      core: {
        dns: {
          enable: true,
          listen: draft.listen.trim() || null,
          ipv6: draft.ipv6,
          'ipv6-timeout': draft.ipv6Timeout.trim() ? Number(draft.ipv6Timeout.trim()) : null,
          'prefer-h3': draft.preferH3,
          'fake-ip-range': draft.fakeIPRange,
          'fake-ip-range6': draft.fakeIPRange6,
          'fake-ip-filter': draft.fakeIPFilter,
          'fake-ip-filter-mode': draft.fakeIPFilterMode,
          'enhanced-mode': draft.enhancedMode,
          'use-hosts': draft.useHosts,
          'use-system-hosts': draft.useSystemHosts,
          'respect-rules': draft.respectRules,
          'default-nameserver': draft.defaultNameserver,
          nameserver: draft.nameserver,
          fallback: draft.fallback,
          'fallback-filter':
            Object.keys(draft.fallbackFilter).length > 0
              ? replaceRecord(
                  controledMihomoConfig?.dns?.['fallback-filter'],
                  draft.fallbackFilter
                )
              : null,
          'proxy-server-nameserver': draft.proxyServerNameserver,
          'direct-nameserver': draft.directNameserver,
          'direct-nameserver-follow-policy': draft.directNameserverFollowPolicy,
          'nameserver-policy':
            Object.keys(draft.nameserverPolicy).length > 0
              ? replaceRecord(
                  controledMihomoConfig?.dns?.['nameserver-policy'],
                  draft.nameserverPolicy
                )
              : null,
          'cache-algorithm': draft.cacheAlgorithm || null
        },
        hosts: hostsObject ? replaceRecord(controledMihomoConfig?.hosts, hostsObject) : null
      }
    })
    setBaseline(draft)
  }

  const save = async (): Promise<void> => {
    if (savingRef.current || saveDisabled) return
    savingRef.current = true
    setSaving(true)
    try {
      await submit(valuesState)
    } catch (error) {
      notifyError(error, { title: t('dns.applyFailed') })
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  return {
    values: valuesState,
    saving,
    changed,
    saveDisabled,
    save,
    setValues,
    fakeIPRangeError,
    fakeIPRange6Error,
    setFakeIPRangeError,
    setFakeIPRange6Error,
    setAdvancedDnsError
  }
}
