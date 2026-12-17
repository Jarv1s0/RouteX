import React, { Suspense } from 'react'
import ReactDOM from 'react-dom/client'
import { ThemeProvider as NextThemesProvider } from 'next-themes'
import { HeroUIProvider } from '@heroui/react'
import '@renderer/assets/traymenu.css'
import '@renderer/utils/install-global-alert'
import TrayMenuApp from '@renderer/TrayMenuApp'
import ErrorBoundary from './components/base/error-boundary'
import { GlobalDialogModal } from './components/base/global-dialog-modal'
import { WindowThemeBridge } from './components/base/window-theme-bridge'
import { AppConfigProvider } from './hooks/use-app-config'
import { ControledMihomoConfigProvider } from './hooks/use-controled-mihomo-config'
import { I18nProvider } from './i18n'

const AppToaster = React.lazy(() => import('./components/base/app-toaster'))

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <HeroUIProvider>
    <NextThemesProvider attribute="class" enableSystem defaultTheme="dark">
      <ErrorBoundary>
        <AppConfigProvider>
          <I18nProvider>
            <Suspense fallback={null}>
              <AppToaster />
            </Suspense>
            <GlobalDialogModal />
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
