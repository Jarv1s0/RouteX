import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Input } from '@heroui/react'

import CollapsibleSettingList, {
  getDisabledSettingTitle
} from '@renderer/components/base/collapsible-setting-list'
import EditableList from '@renderer/components/base/base-list-editor'
import SettingCard from '@renderer/components/base/base-setting-card'
import SettingItem from '@renderer/components/base/base-setting-item'
import { CARD_STYLES } from '@renderer/utils/card-styles'
import { useControledMihomoConfig } from '@renderer/hooks/use-controled-mihomo-config'
import { applyConfigChange } from '@renderer/utils/core-restart'
import { notifyError } from '@renderer/utils/notify'
import { useI18n } from '@renderer/i18n'
import { useAppConfig } from '@renderer/hooks/use-app-config'
import { isValidDomainWildcard } from '@renderer/utils/validate'
import { getDefaultSnifferConfig } from '@shared/defaults/runtime'

import AppSwitch from '@renderer/components/base/app-switch'
interface SnifferEditorValues {
  parsePureIP: boolean
  forceDNSMapping: boolean
  overrideDestination: boolean
  sniff: NonNullable<MihomoSnifferConfig['sniff']>
  skipDomain: string[]
  forceDomain: string[]
  skipDstAddress: string[]
  skipSrcAddress: string[]
  controlSniff: boolean
}

export interface SnifferSettingsEditorState {
  values: SnifferEditorValues
  saving: boolean
  changed: boolean
  saveDisabled: boolean
  save: () => Promise<void>
  setValues: (next: SnifferEditorValues) => void
  handleSniffPortChange: (
    protocol: keyof NonNullable<MihomoSnifferConfig['sniff']>,
    value: string
  ) => void
}

function buildInitialValues(
  appConfig: AppConfig | undefined,
  controledMihomoConfig: Partial<MihomoConfig> | undefined
): SnifferEditorValues {
  const { controlSniff = true } = appConfig || {}
  const { sniffer } = controledMihomoConfig || {}
  const defaultSniffer = getDefaultSnifferConfig()
  const {
    'parse-pure-ip': parsePureIP = defaultSniffer['parse-pure-ip'] ?? true,
    'force-dns-mapping': forceDNSMapping = defaultSniffer['force-dns-mapping'] ?? true,
    'override-destination': overrideDestination = defaultSniffer['override-destination'] ?? false,
    sniff = {
      HTTP: defaultSniffer.sniff?.HTTP ?? { ports: [80, 443], 'override-destination': false },
      TLS: defaultSniffer.sniff?.TLS ?? { ports: [443] },
      QUIC: { ports: [] }
    },
    'skip-domain': skipDomain = defaultSniffer['skip-domain'] ?? [],
    'force-domain': forceDomain = [],
    'skip-dst-address': skipDstAddress = defaultSniffer['skip-dst-address'] ?? [],
    'skip-src-address': skipSrcAddress = []
  } = sniffer || {}

  return {
    parsePureIP,
    forceDNSMapping,
    overrideDestination,
    sniff: {
      HTTP: {
        ports: sniff.HTTP?.ports || [80, 443],
        'override-destination': sniff.HTTP?.['override-destination'] ?? overrideDestination
      },
      TLS: {
        ports: sniff.TLS?.ports || [443]
      },
      QUIC: {
        ports: sniff.QUIC?.ports || []
      }
    },
    skipDomain,
    forceDomain,
    skipDstAddress,
    skipSrcAddress,
    controlSniff
  }
}

export function useSnifferSettingsEditor(): SnifferSettingsEditorState {
  const { t } = useI18n()
  const { controledMihomoConfig } = useControledMihomoConfig()
  const { appConfig } = useAppConfig()

  const initialValues = useMemo(
    () => buildInitialValues(appConfig, controledMihomoConfig),
    [appConfig, controledMihomoConfig]
  )

  const [valuesState, setValuesState] = useState<SnifferEditorValues>(initialValues)
  const [baseline, setBaseline] = useState(initialValues)
  const [saving, setSaving] = useState(false)
  const savingRef = useRef(false)
  const changed = JSON.stringify(valuesState) !== JSON.stringify(baseline)

  useEffect(() => {
    if (!changed && !savingRef.current) {
      setValuesState(initialValues)
      setBaseline(initialValues)
    }
  }, [initialValues, changed, saving])

  const setValues = (next: SnifferEditorValues): void => {
    if (!savingRef.current) setValuesState(next)
  }

  const saveDisabled = useMemo(() => {
    if (!valuesState.controlSniff) return false
    return [...valuesState.skipDomain, ...valuesState.forceDomain].some(
      (domain) => !isValidDomainWildcard(domain).ok
    )
  }, [valuesState.controlSniff, valuesState.forceDomain, valuesState.skipDomain])

  const save = async (): Promise<void> => {
    if (saveDisabled || savingRef.current) return
    savingRef.current = true
    setSaving(true)
    try {
      await applyConfigChange({
        app: { controlSniff: valuesState.controlSniff },
        core: valuesState.controlSniff
          ? {
              sniffer: {
                enable: true,
                'parse-pure-ip': valuesState.parsePureIP,
                'force-dns-mapping': valuesState.forceDNSMapping,
                'override-destination': valuesState.overrideDestination,
                sniff: valuesState.sniff,
                'skip-domain': valuesState.skipDomain,
                'force-domain': valuesState.forceDomain,
                'skip-dst-address': valuesState.skipDstAddress,
                'skip-src-address': valuesState.skipSrcAddress
              }
            }
          : {}
      })
      setBaseline(valuesState)
    } catch (error) {
      notifyError(error, { title: t('sniffer.applyFailed') })
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  const handleSniffPortChange = (
    protocol: keyof NonNullable<MihomoSnifferConfig['sniff']>,
    value: string
  ): void => {
    setValues({
      ...valuesState,
      sniff: {
        ...valuesState.sniff,
        [protocol]: {
          ...valuesState.sniff[protocol],
          ports: value.split(',').map((port) => port.trim())
        }
      }
    })
  }

  return {
    values: valuesState,
    saving,
    changed,
    saveDisabled: saving || saveDisabled,
    save,
    setValues,
    handleSniffPortChange
  }
}

export const SnifferSettingsFormFields: React.FC<{ editor: SnifferSettingsEditorState }> = ({
  editor
}) => {
  const { t } = useI18n()
  const { values, setValues, handleSniffPortChange } = editor
  const snifferFieldsDisabled = !values.controlSniff || editor.saving
  const skipDomainHasError = values.skipDomain.some((item) => !isValidDomainWildcard(item).ok)
  const forceDomainHasError = values.forceDomain.some((item) => !isValidDomainWildcard(item).ok)

  return (
    <div className="space-y-2">
      <SettingCard>
        <SettingItem title={t('page.sniffer.title')} divider>
          <div className="flex items-center gap-2">
            <span
              className={`text-xs ${values.controlSniff ? 'text-primary' : 'text-foreground/70'}`}
            >
              {values.controlSniff ? t('common.enabled') : t('common.disabled')}
            </span>
            <AppSwitch
              size="sm"
              isSelected={values.controlSniff}
              isDisabled={editor.saving}
              onValueChange={(value) => setValues({ ...values, controlSniff: value })}
            />
          </div>
        </SettingItem>
        <SettingItem
          title={getDisabledSettingTitle(t('sniffer.overrideDestination'), snifferFieldsDisabled)}
          divider
        >
          <AppSwitch
            size="sm"
            isSelected={values.overrideDestination}
            isDisabled={snifferFieldsDisabled}
            onValueChange={(value) => {
              setValues({
                ...values,
                overrideDestination: value,
                sniff: {
                  ...values.sniff,
                  HTTP: {
                    ...values.sniff.HTTP,
                    'override-destination': value,
                    ports: values.sniff.HTTP?.ports || [80, 443]
                  }
                }
              })
            }}
          />
        </SettingItem>
        <SettingItem
          title={getDisabledSettingTitle(t('sniffer.forceDnsMapping'), snifferFieldsDisabled)}
          divider
        >
          <AppSwitch
            size="sm"
            isSelected={values.forceDNSMapping}
            isDisabled={snifferFieldsDisabled}
            onValueChange={(value) => {
              setValues({ ...values, forceDNSMapping: value })
            }}
          />
        </SettingItem>
        <SettingItem
          title={getDisabledSettingTitle(t('sniffer.parsePureIp'), snifferFieldsDisabled)}
          divider
        >
          <AppSwitch
            size="sm"
            isSelected={values.parsePureIP}
            isDisabled={snifferFieldsDisabled}
            onValueChange={(value) => {
              setValues({ ...values, parsePureIP: value })
            }}
          />
        </SettingItem>
        <SettingItem
          title={getDisabledSettingTitle(t('sniffer.httpPorts'), snifferFieldsDisabled)}
          divider
        >
          <Input
            size="sm"
            className="w-[50%]"
            classNames={CARD_STYLES.SETTING_INPUT}
            isDisabled={snifferFieldsDisabled}
            placeholder={t('sniffer.portPlaceholder')}
            value={values.sniff.HTTP?.ports.join(',')}
            onValueChange={(value) => handleSniffPortChange('HTTP', value)}
          />
        </SettingItem>
        <SettingItem
          title={getDisabledSettingTitle(t('sniffer.tlsPorts'), snifferFieldsDisabled)}
          divider
        >
          <Input
            size="sm"
            className="w-[50%]"
            classNames={CARD_STYLES.SETTING_INPUT}
            isDisabled={snifferFieldsDisabled}
            placeholder={t('sniffer.portPlaceholder')}
            value={values.sniff.TLS?.ports.join(',')}
            onValueChange={(value) => handleSniffPortChange('TLS', value)}
          />
        </SettingItem>
        <SettingItem
          title={getDisabledSettingTitle(t('sniffer.quicPorts'), snifferFieldsDisabled)}
          divider
        >
          <Input
            size="sm"
            className="w-[50%]"
            classNames={CARD_STYLES.SETTING_INPUT}
            isDisabled={snifferFieldsDisabled}
            placeholder={t('sniffer.portPlaceholder')}
            value={values.sniff.QUIC?.ports.join(',')}
            onValueChange={(value) => handleSniffPortChange('QUIC', value)}
          />
        </SettingItem>
        <CollapsibleSettingList
          title={t('sniffer.skipDomain')}
          countLabel={t('sniffer.itemCount', { count: values.skipDomain.length })}
          isDisabled={snifferFieldsDisabled}
          hasError={skipDomainHasError}
        >
          <EditableList
            items={values.skipDomain}
            validate={(part) => isValidDomainWildcard(part as string)}
            onChange={(list) => setValues({ ...values, skipDomain: list as string[] })}
            placeholder={t('sniffer.placeholder.skipDomain')}
            divider={false}
            inputClassNames={CARD_STYLES.SETTING_INPUT}
            isDisabled={snifferFieldsDisabled}
          />
        </CollapsibleSettingList>
        <CollapsibleSettingList
          title={t('sniffer.forceDomain')}
          countLabel={t('sniffer.itemCount', { count: values.forceDomain.length })}
          isDisabled={snifferFieldsDisabled}
          hasError={forceDomainHasError}
        >
          <EditableList
            items={values.forceDomain}
            validate={(part) => isValidDomainWildcard(part as string)}
            onChange={(list) => setValues({ ...values, forceDomain: list as string[] })}
            placeholder={t('sniffer.placeholder.forceDomain')}
            divider={false}
            inputClassNames={CARD_STYLES.SETTING_INPUT}
            isDisabled={snifferFieldsDisabled}
          />
        </CollapsibleSettingList>
        <CollapsibleSettingList
          title={t('sniffer.skipDstAddress')}
          countLabel={t('sniffer.itemCount', { count: values.skipDstAddress.length })}
          isDisabled={snifferFieldsDisabled}
        >
          <EditableList
            items={values.skipDstAddress}
            onChange={(list) => setValues({ ...values, skipDstAddress: list as string[] })}
            placeholder={t('sniffer.placeholder.skipDstAddress')}
            divider={false}
            inputClassNames={CARD_STYLES.SETTING_INPUT}
            isDisabled={snifferFieldsDisabled}
          />
        </CollapsibleSettingList>
        <CollapsibleSettingList
          title={t('sniffer.skipSrcAddress')}
          countLabel={t('sniffer.itemCount', { count: values.skipSrcAddress.length })}
          divider={false}
          isDisabled={snifferFieldsDisabled}
        >
          <EditableList
            items={values.skipSrcAddress}
            onChange={(list) => setValues({ ...values, skipSrcAddress: list as string[] })}
            placeholder={t('sniffer.placeholder.skipSrcAddress')}
            divider={false}
            inputClassNames={CARD_STYLES.SETTING_INPUT}
            isDisabled={snifferFieldsDisabled}
          />
        </CollapsibleSettingList>
      </SettingCard>
    </div>
  )
}
