import { Component, ErrorInfo, ReactNode } from 'react'
import { tryRecoverDynamicImport } from '@renderer/utils/boot-renderer'
import { copyToClipboard } from '@renderer/utils/clipboard'
import { translate } from '@renderer/i18n'

interface Props {
  children?: ReactNode
}

interface State {
  hasError: boolean
  error: Error | null
}

class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null
  }

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error }
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    if (tryRecoverDynamicImport('runtime', error)) {
      return
    }

    console.error('Uncaught error:', error, errorInfo)
  }

  private handleCopyError = () => {
    const { error } = this.state
    if (error) {
      const text = `Error: ${error.message}\n\nStack:\n${error.stack}`
      void copyToClipboard(text).catch((copyError) => {
        console.error('Failed to copy error details:', copyError)
      })
    }
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div className="fixed inset-0 z-[99999] flex items-center justify-center p-6 bg-background/80 backdrop-blur-xl animate-fade-in">
          <div className="max-w-md w-full bg-content1/80 border border-white/10 shadow-2xl rounded-3xl p-8 flex flex-col items-center text-center space-y-6 animate-pop-in backdrop-blur-2xl ring-1 ring-white/5">
            <div className="relative">
              <div className="absolute inset-0 bg-danger/20 blur-xl rounded-full animate-pulse" />
              <div className="relative p-5 rounded-2xl bg-gradient-to-br from-danger/20 to-danger/5 text-danger border border-danger/10 shadow-inner">
                <span className="block text-5xl font-bold leading-none drop-shadow-sm">!</span>
              </div>
            </div>

            <div className="space-y-2">
              <h2 className="text-3xl font-bold bg-clip-text text-transparent bg-gradient-to-br from-foreground to-foreground/60">
                {translate('errorBoundary.title')}
              </h2>
              <p className="text-foreground/75 text-base leading-relaxed max-w-[90%] mx-auto">
                {translate('errorBoundary.description')}
              </p>
            </div>

            <div className="w-full bg-default-50/50 dark:bg-[#1B1F26]/88 border border-default-100 dark:border-white/[0.07] p-5 rounded-2xl overflow-hidden text-left relative group hover:bg-default-100/50 dark:hover:bg-[#222730]/92 transition-colors">
              <div className="flex items-center gap-2 mb-2 text-foreground/65 text-xs font-semibold uppercase tracking-wider">
                <span className="w-2 h-2 rounded-full bg-danger animate-pulse" />
                Error Details
              </div>
              <code className="block text-xs font-mono text-foreground/85 break-words line-clamp-4 select-text font-medium leading-relaxed">
                {this.state.error?.message}
              </code>
            </div>

            <div className="flex gap-4 w-full pt-2">
              <button
                type="button"
                className="min-h-12 flex-1 rounded-2xl border border-default-200 dark:border-white/[0.09] dark:bg-white/[0.04] px-4 text-sm font-medium text-foreground/90 transition-colors hover:bg-default-100 dark:hover:bg-white/[0.08]"
                onClick={this.handleCopyError}
              >
                {translate('errorBoundary.copy')}
              </button>
              <button
                type="button"
                className="min-h-12 flex-1 rounded-2xl bg-primary px-4 text-sm font-medium text-primary-foreground shadow-lg shadow-primary/20 transition-opacity hover:opacity-hover"
                onClick={() => {
                  this.setState({ hasError: false, error: null })
                  window.location.reload()
                }}
              >
                {translate('errorBoundary.restart')}
              </button>
            </div>
          </div>
        </div>
      )
    }

    return this.props.children
  }
}

export default ErrorBoundary
