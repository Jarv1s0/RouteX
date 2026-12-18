import { Code } from '@heroui/react'
import ReactMarkdown from 'react-markdown'

interface Props {
  children: string
}

import { openExternalUrl } from '@renderer/api/app'
import { notifyError } from '@renderer/utils/notify'

const ReleaseNotesMarkdown: React.FC<Props> = ({ children }) => {
  const content = children.replace(/^\s*#{1,6}[\t ]+更新日志[\t ]*(?:\r?\n|$)\s*/, '')

  return (
    <div className="space-y-2.5 text-foreground/90">
      <ReactMarkdown
        components={{
          a: ({ href, ...props }) => (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary underline underline-offset-2 hover:underline"
              onClick={(e) => {
                if (href) {
                  e.preventDefault()
                  void openExternalUrl(href).catch(notifyError)
                }
              }}
              {...props}
            />
          ),
          p: ({ ...props }) => <p className="leading-6" {...props} />,
          code: ({ children }) => <Code size="sm">{children}</Code>,
          h2: ({ ...props }) => (
            <h2 className="pt-2 text-base font-bold text-foreground" {...props} />
          ),
          h3: ({ ...props }) => (
            <h3 className="pt-1.5 text-sm font-semibold text-foreground" {...props} />
          ),
          ul: ({ ...props }) => <ul className="space-y-1 pl-4 list-disc" {...props} />,
          ol: ({ ...props }) => <ol className="space-y-1 pl-4 list-decimal" {...props} />,
          li: ({ children }) => <li className="leading-6">{children}</li>
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  )
}

export default ReleaseNotesMarkdown
