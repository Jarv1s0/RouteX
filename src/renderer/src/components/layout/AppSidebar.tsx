import React from 'react'
import { useLocation } from 'react-router-dom'
import { Button } from '@heroui/react'
import { ChartColumn, FileText, Map as MapIcon, Settings, Wrench } from 'lucide-react'
import ProfileCard from '@renderer/components/sider/profile-card'
import ProxyCard from '@renderer/components/sider/proxy-card'
import RuleCard from '@renderer/components/sider/rule-card'
import ConnCard from '@renderer/components/sider/conn-card'
import MihomoCoreCard from '@renderer/components/sider/mihomo-core-card'
import SidebarNavCard from '@renderer/components/sider/sidebar-nav-card'
import SidebarNameplate from '@renderer/components/sider/sidebar-nameplate'
import UpdaterButton from '@renderer/components/updater/updater-button'
import MihomoIcon from '@renderer/components/base/mihomo-icon'

import { useAppConfig } from '@renderer/hooks/use-app-config'
import { platform } from '@renderer/utils/init'
import { CARD_STYLES } from '@renderer/utils/card-styles'
import { navigateSidebarRoute, preloadSidebarRoute } from '@renderer/routes'
import { useI18n, type TranslationKey } from '@renderer/i18n'

interface SidebarNavItemConfig {
  labelKey: TranslationKey
  path: string
  icon: React.ComponentType<{ className?: string }>
  iconOnlySizeClass?: string
  showInNarrowList?: boolean
}

const SIDEBAR_NAV_ITEMS: SidebarNavItemConfig[] = [
  {
    labelKey: 'sidebar.stats',
    path: '/stats',
    icon: ChartColumn,
    iconOnlySizeClass: 'text-[17px]',
    showInNarrowList: true
  },
  {
    labelKey: 'sidebar.topology',
    path: '/map',
    icon: MapIcon,
    showInNarrowList: true
  },
  {
    labelKey: 'sidebar.logs',
    path: '/logs',
    icon: FileText,
    iconOnlySizeClass: 'text-[17px]',
    showInNarrowList: true
  },
  {
    labelKey: 'sidebar.tools',
    path: '/tools',
    icon: Wrench,
    showInNarrowList: true
  },
  {
    labelKey: 'sidebar.settings',
    path: '/settings',
    icon: Settings,
    showInNarrowList: false
  }
]

interface LatestVersion {
  version: string
  releaseNotes: string
}

interface AppSidebarProps {
  width: number
  narrowWidth: number
  isNarrow?: boolean
  latest?: LatestVersion
}

const AppSidebar = React.forwardRef<HTMLDivElement, AppSidebarProps>(
  ({ width, narrowWidth, latest }, ref) => {
    const fillCardClassName = 'flex-1'
    const location = useLocation()
    const { t } = useI18n()
    const { appConfig } = useAppConfig()
    const { useWindowFrame = false } = appConfig || {}

    const handleSettingsNavigate = (): void => {
      navigateSidebarRoute('/settings')
    }
    const handleSettingsPreload = (): void => {
      preloadSidebarRoute('/settings')
    }

    const isNarrow = width === narrowWidth

    if (isNarrow) {
      return (
        <div
          ref={ref}
          style={{ width: 'var(--sider-width)' }}
          className="side relative z-[80] h-full shrink-0 pointer-events-auto flex flex-col bg-default-100/50 backdrop-blur-xl border-r border-default-200/50 dark:border-white/5 shadow-[inset_1px_1px_0_rgba(255,255,255,0.15)] dark:shadow-[inset_1px_1px_0_rgba(255,255,255,0.05)] transition-[width] duration-300"
        >
          <div className="app-drag flex justify-center items-center z-40 bg-transparent h-[49px] shrink-0">
            {platform !== 'darwin' && <MihomoIcon className="h-[32px] leading-[32px] text-lg" />}
          </div>
          <div className="app-nodrag flex-1 overflow-y-auto px-1">
            <div className="flex flex-col gap-2 py-1">
              <ProxyCard iconOnly />
              <ConnCard iconOnly />
              <ProfileCard iconOnly />
              <RuleCard iconOnly />
              <MihomoCoreCard iconOnly />
              {SIDEBAR_NAV_ITEMS.filter((item) => item.showInNarrowList).map((item) => (
                <SidebarNavCard
                  key={item.path}
                  iconOnly
                  label={t(item.labelKey)}
                  path={item.path}
                  icon={item.icon}
                  iconOnlySizeClass={item.iconOnlySizeClass}
                />
              ))}
            </div>
          </div>
          <div className="app-nodrag p-2 flex flex-col items-center gap-2 shrink-0 border-t border-divider">
            {latest && latest.version && <UpdaterButton latest={latest} />}
            <Button
              size="sm"
              className="app-nodrag"
              isIconOnly
              color={location.pathname.includes('/settings') ? 'primary' : 'default'}
              variant={location.pathname.includes('/settings') ? 'solid' : 'light'}
              onFocus={handleSettingsPreload}
              onMouseEnter={handleSettingsPreload}
              onPress={handleSettingsNavigate}
              title={t('sidebar.settings')}
            >
              <Settings className="text-[20px]" />
            </Button>
          </div>
        </div>
      )
    }

    return (
      <div
        ref={ref}
        style={{ width: 'var(--sider-width)' }}
        className="side relative z-[80] h-full shrink-0 overflow-y-auto pointer-events-auto bg-default-100/50 backdrop-blur-xl border-r border-default-200/50 dark:border-white/5 shadow-[inset_1px_1px_0_rgba(255,255,255,0.15)] dark:shadow-[inset_1px_1px_0_rgba(255,255,255,0.05)] transition-[width] duration-300 flex flex-col"
      >
        {/* 保留顶部拖拽条与 macOS 无边框红绿灯安全区，去除重复的品牌/设置顶栏 */}
        <div
          className={`app-drag shrink-0 ${
            !useWindowFrame && platform === 'darwin' ? 'h-[38px]' : 'h-2'
          }`}
        />

        <div className="app-nodrag flex flex-col gap-2 px-2 pb-2 flex-1">
          {/* Core State Area */}
          <div className="flex flex-col gap-2">
            <ProxyCard />
            <ConnCard />
          </div>

          {/* Configuration Area */}
          <div
            className={`flex min-h-[180px] shrink-0 flex-col gap-1.5 px-2 py-2 ${CARD_STYLES.ROUNDED} ${CARD_STYLES.SIDEBAR_SECTION}`}
          >
            <ProfileCard compact className="flex-1" />
            <RuleCard compact className="flex-1" />
            <MihomoCoreCard compact className="flex-1" />
          </div>

          {/* Navigation Menu Area */}
          <div
            className={`flex shrink-0 flex-col gap-1.5 px-2 py-2 ${CARD_STYLES.ROUNDED} ${CARD_STYLES.SIDEBAR_SECTION}`}
          >
            {SIDEBAR_NAV_ITEMS.map((item) => (
              <SidebarNavCard
                key={item.path}
                className={fillCardClassName}
                label={t(item.labelKey)}
                path={item.path}
                icon={item.icon}
                iconOnlySizeClass={item.iconOnlySizeClass}
              />
            ))}
          </div>

          <SidebarNameplate latest={latest} />
        </div>
      </div>
    )
  }
)

AppSidebar.displayName = 'AppSidebar'

export default AppSidebar
