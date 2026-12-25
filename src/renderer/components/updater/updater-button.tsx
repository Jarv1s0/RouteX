import { Button } from '@heroui/react'
import React, { Suspense, useEffect, useState } from 'react'
import { Download } from 'lucide-react'
import { cancelUpdate } from '@renderer/api/app'
import { useI18n } from '@renderer/i18n'
import { ON, onIpc } from '@renderer/utils/ipc-channels'
import { notifyError } from '@renderer/utils/notify'

const UpdaterModal = React.lazy(() => import('./updater-modal'))

interface Props {
  latest?: {
    version: string
    releaseNotes: string
  }
  compact?: boolean
}

const UpdaterButton: React.FC<Props> = (props) => {
  const { latest, compact = false } = props
  const { t } = useI18n()
  const [openModal, setOpenModal] = useState(false)
  const [updateStatus, setUpdateStatus] = useState<{
    downloading: boolean
    progress: number
    error?: string
  }>({
    downloading: false,
    progress: 0
  })

  useEffect(() => {
    const handleUpdateStatus = (status: typeof updateStatus): void => {
      setUpdateStatus(status)
    }

    return onIpc(ON.updateStatus, handleUpdateStatus)
  }, [])

  const handleCancelUpdate = async (): Promise<void> => {
    try {
      await cancelUpdate()
      setUpdateStatus({ downloading: false, progress: 0 })
    } catch (error) {
      notifyError(error)
    }
  }

  if (!latest) return null
  const updateLabel = t('sidebar.newVersion', { version: latest.version })

  return (
    <>
      {openModal && (
        <Suspense fallback={null}>
          <UpdaterModal
            version={latest.version}
            releaseNotes={latest.releaseNotes}
            updateStatus={updateStatus}
            onCancel={handleCancelUpdate}
            onClose={() => {
              setOpenModal(false)
            }}
          />
        </Suspense>
      )}
      <Button
        isIconOnly
        aria-label={updateLabel}
        className={`app-nodrag group min-w-0 rounded-lg bg-transparent p-0 text-red-500 transition-colors duration-150 hover:bg-red-500/10 hover:text-red-600 dark:text-red-400 dark:hover:bg-red-400/15 dark:hover:text-red-300 ${
          compact ? 'h-7 w-7' : 'h-8 w-8'
        }`}
        color="danger"
        size="sm"
        title={updateLabel}
        variant="light"
        onPress={() => {
          setOpenModal(true)
        }}
      >
        <Download className="text-[16px] transition-transform duration-150 group-hover:translate-y-0.5" />
      </Button>
    </>
  )
}

export default UpdaterButton
