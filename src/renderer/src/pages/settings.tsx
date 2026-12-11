import { Tab, Tabs } from '@heroui/react'
import BasePage from '@renderer/components/base/base-page'
import GeneralConfig from '@renderer/components/settings/general-config'
import AdvancedSettings from '@renderer/components/settings/advanced-settings'
import { CARD_STYLES } from '@renderer/utils/card-styles'
import { useI18n } from '@renderer/i18n'

const Settings: React.FC = () => {
  const { t } = useI18n()

  return (
    <BasePage title={t('page.settings.title')}>
      <div className="p-2 h-full">
        <Tabs
          aria-label="Settings Options"
          variant="solid"
          radius="lg"
          classNames={{
            ...CARD_STYLES.GLASS_TABS,
            tab: CARD_STYLES.GLASS_TABS.tab + ' px-4',
            panel: 'pt-2 px-0'
          }}
        >
          <Tab key="general" title={t('page.settings.general')}>
            <div className="flex flex-col gap-2">
              <GeneralConfig />
            </div>
          </Tab>
          <Tab key="advanced" title={t('page.settings.advanced')}>
            <div className="flex flex-col">
              <AdvancedSettings />
            </div>
          </Tab>
        </Tabs>
      </div>
    </BasePage>
  )
}

export default Settings
