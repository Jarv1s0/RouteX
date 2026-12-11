import { ModalBody, Snippet } from '@heroui/react'
import React, { useEffect, useState } from 'react'
import { getInterfaces } from '@renderer/utils/mihomo-ipc'
import BaseModal, { BaseModalHeader } from '@renderer/components/base/base-modal'
import { useI18n } from '@renderer/i18n'

interface Props {
  onClose: () => void
}

const InterfaceModal: React.FC<Props> = (props) => {
  const { t } = useI18n()
  const { onClose } = props
  const [info, setInfo] = useState<Record<string, NetworkInterfaceInfo[]>>({})
  const getInfo = async (): Promise<void> => {
    setInfo(await getInterfaces())
  }

  useEffect(() => {
    getInfo()
  }, [])

  return (
    <BaseModal onClose={onClose} maxWidthPx={560}>
      <BaseModalHeader title={t('mihomo.networkInfo')} onClose={onClose} />
      <ModalBody className="pb-6">
        {Object.entries(info).map(([key, value]) => {
          return (
            <div key={key}>
              <h4 className="font-bold">{key}</h4>
              {value.map((v) => {
                return (
                  <div key={v.address}>
                    <div className="mt-2 flex justify-between">
                      {v.family}
                      <Snippet symbol="" size="sm">
                        {v.address}
                      </Snippet>
                    </div>
                  </div>
                )
              })}
            </div>
          )
        })}
      </ModalBody>
    </BaseModal>
  )
}

export default InterfaceModal
