import React, { useEffect, useState } from 'react'
import { Select, SelectItem } from '@heroui/react'
import { getInterfaces } from '@renderer/api/mihomo'
import { useI18n } from '@renderer/i18n'
import { CARD_STYLES } from '@renderer/utils/card-styles'
const InterfaceSelect: React.FC<{
  value: string
  exclude?: string[]
  onChange: (iface: string) => void
}> = ({ value, onChange, exclude = [] }) => {
  const { t } = useI18n()
  const [ifaces, setIfaces] = useState<string[]>([])
  useEffect(() => {
    const fetchInterfaces = async (): Promise<void> => {
      try {
        const names = Object.keys(await getInterfaces())
        setIfaces(names)
      } catch {
        // 忽略网络接口读取失败，保留默认禁用选项
      }
    }
    void fetchInterfaces()
  }, [])

  return (
    <Select
      size="sm"
      aria-label={t('mihomo.outboundInterface')}
      className="w-full max-w-[300px]"
      classNames={CARD_STYLES.GLASS_SELECT}
      selectedKeys={new Set([value])}
      disallowEmptySelection={true}
      onSelectionChange={(v) => onChange(v.currentKey as string)}
    >
      <SelectItem key="">{t('common.disable')}</SelectItem>
      <>
        {ifaces
          .filter((name) => !exclude.includes(name))
          .map((name) => (
            <SelectItem key={name}>{name}</SelectItem>
          ))}
      </>
    </Select>
  )
}

export default InterfaceSelect
