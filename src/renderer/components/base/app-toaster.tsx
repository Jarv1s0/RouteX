import { createPortal } from 'react-dom'
import { Toaster } from 'sonner'

const AppToaster: React.FC = () => {
  return createPortal(
    <Toaster
      position="bottom-right"
      className="[font-family:inherit]! [@media(max-width:600px)]:w-auto! [@media(max-width:600px)]:right-(--mobile-offset-right)!"
      toastOptions={{
        classNames: {
          toast:
            'left-auto! w-max! max-w-full! min-h-8 gap-2! rounded-[1rem]! border! border-transparent! px-3! py-2! ' +
            'bg-primary! text-primary-foreground! text-xs! shadow-lg! shadow-primary/40! ' +
            'dark:bg-[#1A1E26]/94! dark:text-foreground! dark:backdrop-blur-2xl! dark:border-primary/35! dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_16px_38px_rgba(0,0,0,0.62)]! dark:[&_[data-icon]]:text-primary ' +
            'data-[type=success]:bg-success! data-[type=success]:text-success-foreground! data-[type=success]:shadow-success/40! ' +
            'dark:data-[type=success]:bg-[#1A1E26]/94! dark:data-[type=success]:text-foreground! dark:data-[type=success]:border-success/35! dark:data-[type=success]:shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_16px_38px_rgba(0,0,0,0.62)]! dark:data-[type=success]:[&_[data-icon]]:text-success ' +
            'data-[type=warning]:bg-warning! data-[type=warning]:text-warning-foreground! data-[type=warning]:shadow-warning/40! ' +
            'dark:data-[type=warning]:bg-[#1A1E26]/94! dark:data-[type=warning]:text-foreground! dark:data-[type=warning]:border-warning/35! dark:data-[type=warning]:shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_16px_38px_rgba(0,0,0,0.62)]! dark:data-[type=warning]:[&_[data-icon]]:text-warning ' +
            'data-[type=error]:bg-danger-600! dark:data-[type=error]:bg-[#221A1B]/95! data-[type=error]:text-danger-foreground! dark:data-[type=error]:text-foreground! dark:data-[type=error]:border-danger/40! data-[type=error]:shadow-danger/40! dark:data-[type=error]:shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_16px_38px_rgba(0,0,0,0.62)]! dark:data-[type=error]:[&_[data-icon]]:text-[var(--app-danger-text)] ' +
            'focus-visible:outline-2! focus-visible:outline-offset-2! focus-visible:outline-primary!',
          icon: 'm-0! size-3.5! [&>svg]:m-0! [&>svg]:size-full',
          title: 'leading-4!',
          description: 'text-inherit!'
        }
      }}
      style={{ zIndex: 99999 }}
    />,
    document.body
  )
}

export default AppToaster
