import { ModalHeader, ModalBody, Button, Progress } from '@heroui/react'
import React, { Suspense, useState } from 'react'
import { downloadAndInstallUpdate, openExternalUrl } from '@renderer/api/app'
import BaseModal from '@renderer/components/base/base-modal'
import SecondaryModalFooter, {
  SECONDARY_MODAL_ACTION_CLASSNAMES
} from '@renderer/components/base/secondary-modal-footer'
import { Download, X } from 'lucide-react'
import { useI18n } from '@renderer/i18n'
import { notifyError } from '@renderer/utils/notify'

const ReleaseNotesMarkdown = React.lazy(() => import('./release-notes-markdown'))

interface Props {
  version: string
  releaseNotes: string
  updateStatus?: {
    downloading: boolean
    progress: number
    error?: string
  }
  onCancel?: () => void
  onClose: () => void
}

const UpdaterModal: React.FC<Props> = (props) => {
  const { t } = useI18n()
  const { version, releaseNotes, updateStatus, onClose } = props
  const [downloading, setDownloading] = useState(false)
  const onUpdate = async (): Promise<void> => {
    try {
      setDownloading(true)
      await downloadAndInstallUpdate(version)
    } catch (e) {
      notifyError(e)
      setDownloading(false)
    }
  }
  const handleCancel = (): void => {
    onClose()
  }

  const isDownloading = updateStatus?.downloading || downloading

  return (
    <BaseModal
      onClose={onClose}
      isDismissable={!downloading}
      size="md"
      maxWidthPx={560}
      viewportPaddingPx={48}
      classNames={{
        body: 'p-0'
      }}
      contentClassName="w-full max-h-[min(720px,calc(100vh-96px))]"
    >
        <ModalHeader className="flex items-center justify-between gap-4 app-drag px-6 pt-4 pb-2">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
              <Download className="text-lg" />
            </div>
            <div className="min-w-0 flex-1 flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
              <div className="max-w-full shrink-0 truncate text-xl font-semibold">
                {t('updater.versionReady', { version })}
              </div>
              <div className="min-w-0 text-xs font-normal text-foreground/65">
                {t('updater.releaseNotes')}
              </div>
            </div>
          </div>
          {!isDownloading && (
            <Button
              color="primary"
              size="sm"
              variant="flat"
              className="shrink-0 app-nodrag"
              onPress={() => {
                const url = version.includes('-autobuild.')
                  ? 'https://github.com/Jarv1s0/RouteX/releases/tag/autobuild-main'
                  : `https://github.com/Jarv1s0/RouteX/releases/tag/v${version}`
                void openExternalUrl(url).catch(notifyError)
              }}
            >
              {t('updater.openDownload')}
            </Button>
          )}
        </ModalHeader>
        <ModalBody className="p-0">
          <div className="flex-1 max-h-[520px] overflow-y-auto px-6 pt-2 pb-3 text-sm leading-6 select-text">
            <Suspense
              fallback={
                <div className="text-sm text-foreground/75">{t('updater.loadingReleaseNotes')}</div>
              }
            >
              <ReleaseNotesMarkdown>{releaseNotes}</ReleaseNotesMarkdown>
            </Suspense>
          </div>
        </ModalBody>
        {updateStatus?.downloading ? (
          <SecondaryModalFooter className="flex-col items-stretch gap-3">
            <div className="w-full space-y-2 px-1">
              <div className="flex items-center justify-between text-sm">
                <span className="text-foreground/85">{t('updater.downloadProgress')}</span>
                <span className="font-medium">{updateStatus.progress}%</span>
              </div>
              <Progress
                value={updateStatus.progress}
                color="primary"
                size="sm"
                showValueLabel={false}
              />
              {updateStatus.error && (
                <div className="text-danger text-sm mt-1">{updateStatus.error}</div>
              )}
              <div className="text-xs text-foreground/65">{t('updater.cancelUnavailable')}</div>
              <div className="flex justify-end pt-2">
                <Button
                  size="sm"
                  variant="flat"
                  radius="lg"
                  onPress={handleCancel}
                  className={SECONDARY_MODAL_ACTION_CLASSNAMES.cancel}
                >
                  {t('updater.backgroundDownload')}
                </Button>
              </div>
            </div>
          </SecondaryModalFooter>
        ) : (
          <SecondaryModalFooter
            cancelText={t('common.cancel')}
            cancelStartContent={<X className="text-base" />}
            onCancel={handleCancel}
            confirmText={t('updater.updateNow')}
            confirmLoading={downloading}
            confirmStartContent={<Download className="text-base" />}
            onConfirm={() => void onUpdate()}
          />
        )}
    </BaseModal>
  )
}

export default UpdaterModal
