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
            'left-auto! w-max! max-w-full! min-h-8 gap-2! rounded-[1rem]! border-0! px-3! py-2! ' +
            'bg-primary! text-primary-foreground! text-xs! shadow-lg! shadow-primary/40! ' +
            'data-[type=success]:bg-success! data-[type=success]:text-success-foreground! data-[type=success]:shadow-success/40! ' +
            'data-[type=warning]:bg-warning! data-[type=warning]:text-warning-foreground! data-[type=warning]:shadow-warning/40! ' +
            'data-[type=error]:bg-danger-600! dark:data-[type=error]:bg-danger-400! data-[type=error]:text-danger-foreground! data-[type=error]:shadow-danger/40! ' +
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
