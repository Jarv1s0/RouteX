import React, { useMemo } from 'react'
import { Code } from '@heroui/react'
import { openExternalUrl } from '@renderer/api/app'
import { notifyError } from '@renderer/utils/notify'

interface Props {
  children: string
}

type MarkdownBlock =
  | { type: 'heading'; level: number; text: string }
  | { type: 'ul' | 'ol'; items: string[] }
  | { type: 'code'; content: string }
  | { type: 'hr' }
  | { type: 'paragraph'; text: string }

const HEADING_RE = /^(#{1,6})[\t ]+(.*)$/
const UNORDERED_LIST_RE = /^[\t ]*[-*+][\t ]+(.*)$/
const ORDERED_LIST_RE = /^[\t ]*\d+\.[\t ]+(.*)$/
const HR_RE = /^[\t ]*(?:(?:-{3,})|(?:\*{3,})|(?:_{3,}))[\t ]*$/
const FENCE_RE = /^[\t ]*```/
const INLINE_TOKEN_RE = /`([^`]+)`|\[([^\]]+)\]\(([^)\s]+)\)|\*\*([^*]+)\*\*|\*([^*]+)\*/g

function isSafeExternalUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl)
    return parsed.protocol === 'https:' || parsed.protocol === 'http:'
  } catch {
    return false
  }
}

function parseMarkdownBlocks(markdown: string): MarkdownBlock[] {
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n')
  const blocks: MarkdownBlock[] = []
  let i = 0

  while (i < lines.length) {
    const line = lines[i]
    const trimmed = line.trim()

    if (!trimmed) {
      i += 1
      continue
    }

    if (FENCE_RE.test(line)) {
      const codeLines: string[] = []
      i += 1
      while (i < lines.length && !FENCE_RE.test(lines[i])) {
        codeLines.push(lines[i])
        i += 1
      }
      if (i < lines.length && FENCE_RE.test(lines[i])) {
        i += 1
      }
      blocks.push({ type: 'code', content: codeLines.join('\n') })
      continue
    }

    const headingMatch = line.match(HEADING_RE)
    if (headingMatch) {
      blocks.push({
        type: 'heading',
        level: headingMatch[1].length,
        text: headingMatch[2].replace(/[\t ]+#+[\t ]*$/, '').trim()
      })
      i += 1
      continue
    }

    if (HR_RE.test(line)) {
      blocks.push({ type: 'hr' })
      i += 1
      continue
    }

    if (UNORDERED_LIST_RE.test(line)) {
      const items: string[] = []
      while (i < lines.length) {
        const match = lines[i].match(UNORDERED_LIST_RE)
        if (!match) break
        items.push(match[1].trim())
        i += 1
      }
      blocks.push({ type: 'ul', items })
      continue
    }

    if (ORDERED_LIST_RE.test(line)) {
      const items: string[] = []
      while (i < lines.length) {
        const match = lines[i].match(ORDERED_LIST_RE)
        if (!match) break
        items.push(match[1].trim())
        i += 1
      }
      blocks.push({ type: 'ol', items })
      continue
    }

    const paragraphLines: string[] = [trimmed]
    i += 1
    while (i < lines.length) {
      const nextLine = lines[i]
      const nextTrimmed = nextLine.trim()
      if (
        !nextTrimmed ||
        FENCE_RE.test(nextLine) ||
        HEADING_RE.test(nextLine) ||
        HR_RE.test(nextLine) ||
        UNORDERED_LIST_RE.test(nextLine) ||
        ORDERED_LIST_RE.test(nextLine)
      ) {
        break
      }
      paragraphLines.push(nextTrimmed)
      i += 1
    }
    blocks.push({ type: 'paragraph', text: paragraphLines.join(' ') })
  }

  return blocks
}

function renderInlineMarkdown(text: string, keyPrefix: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = []
  INLINE_TOKEN_RE.lastIndex = 0
  let lastIndex = 0
  let tokenIndex = 0

  for (const match of text.matchAll(INLINE_TOKEN_RE)) {
    const start = match.index ?? 0
    if (start > lastIndex) {
      nodes.push(text.slice(lastIndex, start))
    }

    const key = `${keyPrefix}-${tokenIndex++}`
    if (match[1] !== undefined) {
      nodes.push(
        <Code key={key} size="sm">
          {match[1]}
        </Code>
      )
    } else if (match[2] !== undefined && match[3] !== undefined) {
      const label = match[2]
      const href = match[3]
      if (isSafeExternalUrl(href)) {
        nodes.push(
          <a
            key={key}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="text-primary underline underline-offset-2 hover:underline"
            onClick={(e) => {
              e.preventDefault()
              void openExternalUrl(href).catch(notifyError)
            }}
          >
            {label}
          </a>
        )
      } else {
        nodes.push(label)
      }
    } else if (match[4] !== undefined) {
      nodes.push(
        <strong key={key} className="font-semibold text-foreground">
          {match[4]}
        </strong>
      )
    } else if (match[5] !== undefined) {
      nodes.push(<em key={key}>{match[5]}</em>)
    }

    lastIndex = start + match[0].length
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex))
  }

  return nodes
}

const ReleaseNotesMarkdown: React.FC<Props> = ({ children }) => {
  const blocks = useMemo(() => {
    const content = children.replace(/^\s*#{1,6}[\t ]+更新日志[\t ]*(?:\r?\n|$)\s*/, '')
    return parseMarkdownBlocks(content)
  }, [children])

  return (
    <div className="space-y-2.5 text-foreground/90">
      {blocks.map((block, index) => {
        const key = `block-${index}`
        switch (block.type) {
          case 'heading':
            return block.level <= 2 ? (
              <h2 key={key} className="pt-2 text-base font-bold text-foreground">
                {renderInlineMarkdown(block.text, key)}
              </h2>
            ) : (
              <h3 key={key} className="pt-1.5 text-sm font-semibold text-foreground">
                {renderInlineMarkdown(block.text, key)}
              </h3>
            )
          case 'ul':
            return (
              <ul key={key} className="space-y-1 pl-4 list-disc">
                {block.items.map((item, itemIndex) => (
                  // eslint-disable-next-line @eslint-react/no-array-index-key -- Parsed release-note lines are immutable, stateless text and may repeat.
                  <li key={`${key}-${itemIndex}`} className="leading-6">
                    {renderInlineMarkdown(item, `${key}-${itemIndex}`)}
                  </li>
                ))}
              </ul>
            )
          case 'ol':
            return (
              <ol key={key} className="space-y-1 pl-4 list-decimal">
                {block.items.map((item, itemIndex) => (
                  // eslint-disable-next-line @eslint-react/no-array-index-key -- Parsed release-note lines are immutable, stateless text and may repeat.
                  <li key={`${key}-${itemIndex}`} className="leading-6">
                    {renderInlineMarkdown(item, `${key}-${itemIndex}`)}
                  </li>
                ))}
              </ol>
            )
          case 'code':
            return (
              <pre
                key={key}
                className="overflow-x-auto rounded-lg bg-default-100/80 dark:bg-white/[0.06] px-3 py-2 font-mono text-xs leading-5 text-foreground/90"
              >
                <code>{block.content}</code>
              </pre>
            )
          case 'hr':
            return <hr key={key} className="border-default-200/70 dark:border-white/[0.08]" />
          case 'paragraph':
            return (
              <p key={key} className="leading-6">
                {renderInlineMarkdown(block.text, key)}
              </p>
            )
        }
      })}
    </div>
  )
}

export default ReleaseNotesMarkdown
