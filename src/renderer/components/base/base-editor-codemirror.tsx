import React, { type RefObject, useEffect, useMemo, useRef } from 'react'
import { autocompletion, closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete'
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import { css } from '@codemirror/lang-css'
import { javascript } from '@codemirror/lang-javascript'
import { json, jsonParseLinter } from '@codemirror/lang-json'
import { yaml } from '@codemirror/lang-yaml'
import {
  HighlightStyle,
  bracketMatching,
  defaultHighlightStyle,
  foldGutter,
  foldKeymap,
  indentOnInput,
  syntaxHighlighting
} from '@codemirror/language'
import { forceLinting, lintGutter, linter } from '@codemirror/lint'
import { MergeView, unifiedMergeView } from '@codemirror/merge'
import { highlightSelectionMatches, searchKeymap } from '@codemirror/search'
import { EditorState, type Extension } from '@codemirror/state'
import {
  crosshairCursor,
  drawSelection,
  dropCursor,
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
  rectangularSelection
} from '@codemirror/view'
import { useTheme } from 'next-themes'
import { translate, useI18n } from '@renderer/i18n'
import type { BaseEditorProps, Language } from './base-editor.shared'
import { createMihomoYamlSupport } from '@renderer/utils/mihomo-yaml-language'
import type { MihomoYamlOptions } from '@renderer/utils/mihomo-yaml-diagnostics'
import useSWR from 'swr'
import { mihomoVersion } from '@renderer/api/mihomo'
import { onMihomoCoreChanged } from '@renderer/utils/mihomo-core-events'
import { ON, onIpc } from '@renderer/utils/ipc-channels'
import { EDITOR_MONO_FONT_FAMILY } from '@renderer/utils/fonts'

interface CodeMirrorViewProps extends BaseEditorProps {
  validationRevision?: string
  extensions: Extension[]
  suppressChangeRef: RefObject<boolean>
}

interface CodeMirrorEditorViewProps extends CodeMirrorViewProps {
  unifiedOriginalValue?: string
}

type EditorSettings = {
  isLight: boolean
}

const editorContainerClassName = 'h-full w-full overflow-hidden'
const mergeViewWrapperClassName = 'flex h-full min-h-0 w-full flex-col overflow-hidden'
const mergeHeaderClassName =
  'grid shrink-0 grid-cols-2 border-b border-default-200/70 dark:border-white/[0.06] bg-content1 dark:bg-[#15181E] text-xs font-medium text-foreground/80'
const mergeHeaderItemClassName = 'px-4 py-2'
const mergeContainerClassName = 'min-h-0 flex-1 w-full overflow-auto'
const getSelectionBackground = (isLight: boolean): string =>
  isLight
    ? 'hsl(var(--heroui-primary) / 0.22) !important'
    : 'hsl(var(--heroui-primary) / 0.30) !important'
const getSelectionMatchBackground = (isLight: boolean): string =>
  isLight
    ? 'hsl(var(--heroui-primary) / 0.12) !important'
    : 'hsl(var(--heroui-primary) / 0.14) !important'

const DARK_SYNTAX_COLOR_MAP: Record<string, string> = {
  '#404740': '#9aa4b6',
  '#708': '#c2a6f5',
  '#219': '#66d9e8',
  '#164': '#f0b972',
  '#a11': '#96e0a8',
  '#e40': '#f4a261',
  '#00f': '#7cc4fa',
  '#30a': '#b79ef5',
  '#085': '#5fd4b3',
  '#167': '#7dd3fc',
  '#256': '#8ecae6',
  '#00c': '#6cb6ff',
  '#940': '#747f94',
  '#f00': '#e57373'
}

const darkHighlightStyle = HighlightStyle.define(
  defaultHighlightStyle.specs.map((spec) =>
    spec.color && DARK_SYNTAX_COLOR_MAP[spec.color]
      ? { ...spec, color: DARK_SYNTAX_COLOR_MAP[spec.color] }
      : spec
  )
)
const createFoldMarker = (open: boolean): HTMLElement => {
  const marker = document.createElement('span')
  marker.className = `cm-foldMarker ${open ? 'cm-foldMarker-open' : 'cm-foldMarker-closed'}`
  marker.setAttribute('aria-hidden', 'true')
  return marker
}

const useEditorSettings = (): EditorSettings => {
  const { theme, systemTheme } = useTheme()
  const trueTheme = theme === 'system' ? systemTheme : theme

  return {
    isLight: trueTheme?.includes('light') ?? false
  }
}

const LARGE_DOCUMENT_CHAR_THRESHOLD = 120_000
const LARGE_DOCUMENT_LINE_THRESHOLD = 3_000

const isLargeEditorDocument = (value: string): boolean => {
  if (value.length >= LARGE_DOCUMENT_CHAR_THRESHOLD) return true
  let lines = 1
  let index = -1
  while ((index = value.indexOf('\n', index + 1)) !== -1) {
    lines += 1
    if (lines >= LARGE_DOCUMENT_LINE_THRESHOLD) return true
  }
  return false
}

const languageExtensions = (language: Language, enableLinter: boolean): Extension[] => {
  switch (language) {
    case 'css':
      return [css()]
    case 'javascript':
      return [javascript()]
    case 'json':
      return enableLinter ? [json(), linter(jsonParseLinter())] : [json()]
    case 'yaml':
      return [yaml()]
    case 'text':
      return []
  }
}

const createTheme = (isLight: boolean): Extension =>
  EditorView.theme(
    {
      '&': {
        height: '100%',
        backgroundColor: 'transparent',
        color: 'hsl(var(--heroui-foreground))',
        fontSize: '14px'
      },
      '&.cm-focused': {
        outline: 'none'
      },
      '.cm-scroller': {
        fontFamily: EDITOR_MONO_FONT_FAMILY,
        lineHeight: '1.5'
      },
      '.cm-content': {
        minHeight: '100%',
        padding: '16px 0',
        caretColor: 'hsl(var(--heroui-primary))'
      },
      '.cm-line': {
        padding: '0 14px'
      },
      '.cm-gutters': {
        backgroundColor: 'transparent',
        borderRight: isLight
          ? '1px solid hsl(var(--heroui-default-200) / 0.6)'
          : '1px solid rgba(255, 255, 255, 0.06)',
        color: 'hsl(var(--heroui-foreground) / 0.55)'
      },
      '.cm-activeLine, .cm-activeLineGutter': {
        backgroundColor: isLight
          ? 'hsl(var(--heroui-default-100) / 0.65)'
          : 'rgba(255, 255, 255, 0.035)'
      },
      '.cm-selectionBackground, &.cm-focused .cm-selectionBackground': {
        backgroundColor: getSelectionBackground(isLight)
      },
      '&.cm-focused ::selection': {
        backgroundColor: getSelectionBackground(isLight)
      },
      '.cm-selectionMatch': {
        backgroundColor: getSelectionMatchBackground(isLight)
      },
      '.cm-cursor': {
        borderLeftColor: 'hsl(var(--heroui-primary))'
      },
      '.cm-foldGutter': {
        width: '18px'
      },
      '.cm-foldGutter .cm-gutterElement': {
        alignItems: 'center',
        display: 'flex',
        justifyContent: 'center',
        padding: '0'
      },
      '.cm-foldMarker': {
        alignItems: 'center',
        borderRadius: '4px',
        color: 'hsl(var(--heroui-foreground) / 0.65)',
        display: 'inline-flex',
        height: '16px',
        justifyContent: 'center',
        transition: 'background-color 140ms ease, color 140ms ease, opacity 140ms ease',
        width: '16px'
      },
      '.cm-foldMarker::before': {
        borderBottom: '1.5px solid currentColor',
        borderRight: '1.5px solid currentColor',
        content: '""',
        height: '6px',
        transform: 'translateX(-1px) rotate(-45deg)',
        transformOrigin: '50% 50%',
        width: '6px'
      },
      '.cm-foldMarker-open::before': {
        transform: 'translateY(-1px) rotate(45deg)'
      },
      '.cm-foldGutter .cm-gutterElement:hover .cm-foldMarker': {
        backgroundColor: isLight
          ? 'hsl(var(--heroui-default-200) / 0.7)'
          : 'rgba(255, 255, 255, 0.08)',
        color: 'hsl(var(--heroui-foreground))',
        opacity: '1'
      },
      '.cm-tooltip': {
        border: isLight
          ? '1px solid hsl(var(--heroui-default-200) / 0.75)'
          : '1px solid rgba(255, 255, 255, 0.095)',
        borderRadius: '8px',
        backgroundColor: isLight ? 'hsl(var(--heroui-content1))' : 'rgba(26, 30, 38, 0.96)',
        color: 'hsl(var(--heroui-foreground))',
        boxShadow: isLight
          ? '0 12px 30px hsl(var(--heroui-foreground) / 0.12)'
          : '0 16px 36px rgba(0, 0, 0, 0.55)'
      },
      '.cm-tooltip-autocomplete ul li[aria-selected]': {
        backgroundColor: 'hsl(var(--heroui-primary) / 0.14)',
        color: 'hsl(var(--heroui-foreground))'
      },
      '.cm-diagnostic': {
        padding: '2px 0'
      },
      '.cm-mergeView': {
        height: '100%'
      },
      '.cm-mergeViewEditors': {
        height: '100%'
      },
      '.cm-mergeViewEditor': {
        height: '100%'
      },
      '.cm-mergeViewEditor .cm-editor': {
        height: '100%'
      }
    },
    { dark: !isLight }
  )

const compactPaddingTheme = EditorView.theme({
  '.cm-content': {
    padding: '0 0 8px !important'
  }
})

const createExtensions = ({
  language,
  readOnly,
  isLight,
  isLargeDocument = false,
  compactPadding,
  suppressNativeContextMenu,
  onNativeContextMenu,
  onChangeRef,
  suppressChangeRef,
  yamlOptionsRef
}: {
  language: Language
  readOnly: boolean
  isLight: boolean
  isLargeDocument?: boolean
  compactPadding?: boolean
  suppressNativeContextMenu?: boolean
  onNativeContextMenu?: (event: MouseEvent) => void
  onChangeRef?: RefObject<((value: string) => void) | undefined>
  suppressChangeRef?: RefObject<boolean>
  yamlOptionsRef?: RefObject<MihomoYamlOptions>
}): Extension[] => {
  const enableRichLanguage = !(readOnly && isLargeDocument)
  const enableLinterAndCompletion = !readOnly && !isLargeDocument
  const enableFolding = !isLargeDocument && language !== 'text'

  return [
    lineNumbers(),
    highlightActiveLineGutter(),
    ...(enableFolding
      ? [
          foldGutter({
            markerDOM: createFoldMarker
          }),
          bracketMatching()
        ]
      : []),
    ...(!readOnly ? [history(), dropCursor(), indentOnInput(), closeBrackets()] : []),
    drawSelection(),
    EditorState.allowMultipleSelections.of(true),
    ...(enableLinterAndCompletion
      ? [
          language === 'yaml'
            ? createMihomoYamlSupport(() => yamlOptionsRef?.current || {})
            : autocompletion(),
          lintGutter()
        ]
      : []),
    rectangularSelection(),
    crosshairCursor(),
    highlightActiveLine(),
    ...(!isLargeDocument ? [highlightSelectionMatches()] : []),
    ...(enableRichLanguage
      ? [
          syntaxHighlighting(isLight ? defaultHighlightStyle : darkHighlightStyle, {
            fallback: true
          }),
          ...languageExtensions(language, enableLinterAndCompletion)
        ]
      : []),
    ...(!isLargeDocument ? [EditorView.lineWrapping] : []),
    EditorState.tabSize.of(['yaml', 'javascript', 'json'].includes(language) ? 2 : 4),
    EditorState.readOnly.of(readOnly),
    EditorView.editable.of(true),
    EditorView.domEventHandlers({
      contextmenu: (event) => {
        onNativeContextMenu?.(event)
        if (!suppressNativeContextMenu) return false
        event.preventDefault()
        return true
      }
    }),
    createTheme(isLight),
    compactPadding ? compactPaddingTheme : [],
    keymap.of([
      ...(!readOnly ? [indentWithTab, ...closeBracketsKeymap, ...historyKeymap] : []),
      ...defaultKeymap,
      ...searchKeymap,
      ...(enableFolding ? foldKeymap : [])
    ]),
    ...(!readOnly
      ? [
          EditorView.updateListener.of((update) => {
            if (update.docChanged && !suppressChangeRef?.current) {
              onChangeRef?.current?.(update.state.doc.toString())
            }
          })
        ]
      : [])
  ]
}

const replaceDocument = (
  view: EditorView,
  value: string,
  suppressChangeRef: RefObject<boolean>
): void => {
  if (view.state.doc.toString() === value) return

  suppressChangeRef.current = true
  try {
    view.dispatch({
      changes: {
        from: 0,
        to: view.state.doc.length,
        insert: value
      }
    })
  } finally {
    suppressChangeRef.current = false
  }
}

const CodeMirrorEditorView: React.FC<CodeMirrorEditorViewProps> = ({
  value,
  extensions,
  suppressChangeRef,
  unifiedOriginalValue,
  validationRevision
}) => {
  const containerRef = useRef<HTMLDivElement>(null)
  const viewRef = useRef<EditorView | undefined>(undefined)
  const valueRef = useRef(value)
  valueRef.current = value

  useEffect(() => {
    if (!containerRef.current) return

    const view = new EditorView({
      parent: containerRef.current,
      state: EditorState.create({
        doc: valueRef.current,
        extensions:
          unifiedOriginalValue === undefined
            ? extensions
            : [
                ...extensions,
                unifiedMergeView({
                  original: unifiedOriginalValue,
                  gutter: true,
                  highlightChanges: true
                })
              ]
      })
    })
    viewRef.current = view

    return () => {
      view.destroy()
      viewRef.current = undefined
    }
  }, [extensions, unifiedOriginalValue])

  useEffect(() => {
    const view = viewRef.current
    if (view) {
      replaceDocument(view, value, suppressChangeRef)
    }
  }, [suppressChangeRef, value])
  useEffect(() => {
    if (viewRef.current) forceLinting(viewRef.current)
  }, [validationRevision])

  return <div ref={containerRef} className={editorContainerClassName} />
}

const CodeMirrorSideBySideDiffView: React.FC<CodeMirrorViewProps> = ({
  value,
  originalValue = '',
  diffOriginalLabel = translate('configViewer.diffSource'),
  diffModifiedLabel = translate('configViewer.diffModified'),
  language,
  extensions,
  suppressChangeRef,
  validationRevision
}) => {
  const containerRef = useRef<HTMLDivElement>(null)
  const mergeViewRef = useRef<MergeView | undefined>(undefined)
  const valueRef = useRef(value)
  valueRef.current = value
  const { isLight } = useEditorSettings()
  const isLargeOriginal = useMemo(() => isLargeEditorDocument(originalValue), [originalValue])
  const originalExtensions = useMemo(
    () =>
      createExtensions({
        language,
        readOnly: true,
        isLight,
        isLargeDocument: isLargeOriginal
      }),
    [isLargeOriginal, isLight, language]
  )

  useEffect(() => {
    if (!containerRef.current) return

    const mergeView = new MergeView({
      parent: containerRef.current,
      a: {
        doc: originalValue,
        extensions: originalExtensions
      },
      b: {
        doc: valueRef.current,
        extensions
      },
      gutter: true,
      highlightChanges: true
    })
    mergeViewRef.current = mergeView

    return () => {
      mergeView.destroy()
      mergeViewRef.current = undefined
    }
  }, [extensions, originalExtensions, originalValue])

  useEffect(() => {
    const mergeView = mergeViewRef.current
    if (mergeView) {
      replaceDocument(mergeView.b, value, suppressChangeRef)
    }
  }, [suppressChangeRef, value])
  useEffect(() => {
    if (mergeViewRef.current) forceLinting(mergeViewRef.current.b)
  }, [validationRevision])

  return (
    <div className={mergeViewWrapperClassName}>
      <div className={mergeHeaderClassName}>
        <div className={mergeHeaderItemClassName}>{diffOriginalLabel}</div>
        <div className={mergeHeaderItemClassName}>{diffModifiedLabel}</div>
      </div>
      <div ref={containerRef} className={mergeContainerClassName} />
    </div>
  )
}

export const BaseEditorCodeMirror: React.FC<BaseEditorProps> = (props) => {
  const { isLight } = useEditorSettings()
  const { locale } = useI18n()
  const {
    data: coreVersion,
    error: coreVersionError,
    mutate: refreshCoreVersion
  } = useSWR(props.language === 'yaml' ? 'mihomoVersion' : null, mihomoVersion, {
    shouldRetryOnError: false,
    revalidateOnFocus: false
  })
  useEffect(() => {
    if (props.language !== 'yaml') return
    const refresh = (): void => {
      void refreshCoreVersion().catch(() => undefined)
    }
    const offChanged = onMihomoCoreChanged(refresh)
    const offStarted = onIpc(ON.coreStarted, refresh)
    return () => {
      offChanged()
      offStarted()
    }
  }, [props.language, refreshCoreVersion])
  const yamlOptionsRef = useRef<MihomoYamlOptions>({})
  yamlOptionsRef.current = {
    version: coreVersionError ? undefined : coreVersion?.version,
    locale,
    mode: props.yamlMode || 'auto'
  }
  const {
    originalValue,
    diffRenderSideBySide = false,
    readOnly = false,
    compactPadding = false,
    suppressNativeContextMenu = false,
    onNativeContextMenu,
    language,
    onChange
  } = props
  const onChangeRef = useRef(onChange)
  const suppressChangeRef = useRef(false)

  useEffect(() => {
    onChangeRef.current = onChange
  }, [onChange])

  const isLargeDocument = useMemo(() => isLargeEditorDocument(props.value), [props.value])

  const extensions = useMemo(
    () =>
      createExtensions({
        language,
        readOnly,
        isLight,
        isLargeDocument,
        compactPadding,
        suppressNativeContextMenu,
        onNativeContextMenu,
        onChangeRef,
        suppressChangeRef,
        yamlOptionsRef
      }),
    [
      compactPadding,
      isLargeDocument,
      isLight,
      language,
      onNativeContextMenu,
      readOnly,
      suppressNativeContextMenu
    ]
  )

  const runtimeProps = {
    ...props,
    validationRevision: `${coreVersionError ? '' : coreVersion?.version || ''}:${locale}:${props.yamlMode || 'auto'}`,
    extensions,
    suppressChangeRef
  }

  if (originalValue !== undefined) {
    if (diffRenderSideBySide) {
      return <CodeMirrorSideBySideDiffView {...runtimeProps} />
    }

    return <CodeMirrorEditorView {...runtimeProps} unifiedOriginalValue={originalValue} />
  }

  return <CodeMirrorEditorView {...runtimeProps} />
}
