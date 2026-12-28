import React, { Suspense, useEffect } from 'react'
import ReactDOM from 'react-dom/client'
import { ThemeProvider as NextThemesProvider } from 'next-themes'
import { HeroUIProvider } from '@heroui/react'
import { toast } from 'sonner'
import '@renderer/assets/traymenu.css'
import '@renderer/utils/install-global-alert'
import TrayMenuApp from '@renderer/TrayMenuApp'
import ErrorBoundary from './components/base/error-boundary'
import { WindowThemeBridge } from './components/base/window-theme-bridge'
import { AppConfigProvider } from './hooks/use-app-config'
import { ControledMihomoConfigProvider } from './hooks/use-controled-mihomo-config'
import { I18nProvider, translate } from './i18n'

const AppToaster = React.lazy(() => import('./components/base/app-toaster'))

const TrayDialogToastBridge: React.FC = () => {
  useEffect(() => {
    const handleDialogEvent = (event: Event): void => {
      const detail = (event as CustomEvent<{ type?: string; title?: string; content?: string }>)
        .detail
      const type = detail?.type === 'info' ? 'info' : 'error'
      const title =
        detail?.title || translate(type === 'error' ? 'dialog.error' : 'dialog.info')
      const content = detail?.content?.trim()
      const notify = type === 'info' ? toast.info : toast.error
      if (content) {
        notify(title, { description: content })
      } else {
        notify(title)
      }
    }

    window.addEventListener('show-global-dialog', handleDialogEvent)
    window.addEventListener('show-global-error', handleDialogEvent)
    return () => {
      window.removeEventListener('show-global-dialog', handleDialogEvent)
      window.removeEventListener('show-global-error', handleDialogEvent)
    }
  }, [])

  return null
}

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <HeroUIProvider>
    <NextThemesProvider attribute="class" enableSystem defaultTheme="dark">
      <ErrorBoundary>
        <AppConfigProvider>
          <I18nProvider>
            <Suspense fallback={null}>
              <AppToaster />
            </Suspense>
            <TrayDialogToastBridge />
            <ControledMihomoConfigProvider>
              <WindowThemeBridge />
              <TrayMenuApp />
            </ControledMihomoConfigProvider>
          </I18nProvider>
        </AppConfigProvider>
      </ErrorBoundary>
    </NextThemesProvider>
  </HeroUIProvider>
)
