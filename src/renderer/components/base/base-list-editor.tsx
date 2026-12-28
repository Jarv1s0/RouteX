import React, { useState } from 'react'
import { Button, Divider, Input } from '@heroui/react'
import { Trash2 } from 'lucide-react'
import type { ValidationResult } from '@renderer/utils/validate'
import { translate } from '@renderer/i18n'

function normalizeValidationResult(
  result: boolean | ValidationResult,
  fallbackError: string
): ValidationResult {
  return typeof result === 'boolean'
    ? { ok: result, error: result ? undefined : fallbackError }
    : result
}

interface EditableListProps {
  title?: string
  items:
    | string[]
    | Record<string, string | string[]>
    | Array<{ key: string; value: string | string[] }>
  onChange: (items: unknown) => void
  placeholder?: string
  part2Placeholder?: string
  parse?: (item: string) => { part1: string; part2?: string }
  format?: (part1: string, part2?: string) => string
  disableFirst?: boolean
  divider?: boolean
  objectMode?: 'keyValue' | 'array' | 'record'
  validate?: (part1: string, part2?: string) => boolean | ValidationResult
  validatePart1?: (part1: string) => boolean | ValidationResult
  validatePart2?: (part2: string) => boolean | ValidationResult
  inputClassNames?: {
    input?: string
    inputWrapper?: string
  }
  isDisabled?: boolean
}

const EditableList: React.FC<EditableListProps> = ({
  title,
  items = [],
  onChange,
  placeholder = '',
  part2Placeholder = '',
  parse,
  format,
  disableFirst = false,
  divider = true,
  objectMode,
  validate,
  validatePart1,
  validatePart2,
  inputClassNames,
  isDisabled = false
}) => {
  const isDual = !!parse && !!format

  let processedItems: Array<{ part1: string; part2?: string }> = []

  if (objectMode === 'record' && !Array.isArray(items)) {
    processedItems = Object.entries(items).map(([key, value]) => ({
      part1: key,
      part2: Array.isArray(value) ? value.join(',') : String(value)
    }))
  } else if (objectMode === 'keyValue' && Array.isArray(items)) {
    processedItems = (items as Array<{ key: string; value: string | string[] }>).map((item) => ({
      part1: item.key,
      part2: Array.isArray(item.value) ? item.value.join(',') : String(item.value)
    }))
  } else if (objectMode === 'array' && Array.isArray(items)) {
    processedItems = (items as string[]).map((value) => ({ part1: value }))
  } else if (isDual && Array.isArray(items)) {
    processedItems = (items as string[]).map((it) => ({ ...parse!(it) }))
  } else if (Array.isArray(items)) {
    processedItems = (items as string[]).map((i) => ({ part1: i }))
  }

  const extra = isDual || objectMode ? { part1: '', part2: '' } : { part1: '' }
  const displayed = [...processedItems, extra]

  const [rowState, setRowState] = useState(() => ({
    ids: Array.from({ length: displayed.length }, (_, index) => index + 1),
    nextId: displayed.length
  }))
  const rowIds = rowState.ids
  if (rowIds.length !== displayed.length) {
    const addedCount = Math.max(0, displayed.length - rowIds.length)
    setRowState({
      ids: [
        ...rowIds.slice(0, displayed.length),
        ...Array.from({ length: addedCount }, (_, index) => rowState.nextId + index + 1)
      ],
      nextId: rowState.nextId + addedCount
    })
  }

  const handleUpdate = (idx: number, part1: string, part2?: string): void => {
    const isEmpty = !part1.trim() && (!part2 || !part2.trim())
    const nextItems = [...processedItems]

    if (idx < nextItems.length && isEmpty) {
      nextItems.splice(idx, 1)
      setRowState((prev) => ({ ...prev, ids: prev.ids.filter((_, i) => i !== idx) }))
    } else if (idx === nextItems.length) {
      if (isEmpty) return
      nextItems.push({ part1, part2 })
      setRowState((prev) => ({ ids: [...prev.ids, prev.nextId + 1], nextId: prev.nextId + 1 }))
    } else {
      nextItems[idx] = { part1, part2 }
    }

    if (objectMode === 'array') {
      const result: string[] = nextItems.map((item) => item.part1)
      onChange(result)
      return
    }

    if (objectMode === 'record') {
      const result: Record<string, string[]> = {}
      nextItems.forEach((item) => {
        if (item.part1.trim()) {
          const values = item.part2 ? item.part2.split(',').map((s) => s.trim()) : []
          result[item.part1] = values
        }
      })
      onChange(result)
      return
    }

    if (objectMode === 'keyValue') {
      const result = nextItems.map((item) => ({
        key: item.part1,
        value: item.part2 ? item.part2.split(',').map((s) => s.trim()) : []
      }))
      onChange(result)
      return
    }

    if (isDual) {
      const formatted = nextItems.map(({ part1, part2 }) => format!(part1, part2))
      onChange(formatted)
      return
    }

    onChange(nextItems.map((item) => item.part1))
  }

  return (
    <>
      <div
        className={`flex flex-col space-y-2 ${!title ? 'mt-2' : ''} px-2 ${isDisabled ? 'opacity-60' : ''}`}
      >
        {title && (
          <h4 className={`text-sm font-medium ${isDisabled ? 'text-foreground/40' : 'text-foreground'}`}>{title}</h4>
        )}
        {displayed.map((entry, idx) => {
          const disabled = disableFirst && idx === 0
          const inputDisabled = isDisabled || disabled
          const isExtra = idx === processedItems.length
          const isEmpty = !entry.part1.trim() && (!entry.part2 || !entry.part2.trim())
          const rowKey = rowIds[idx] ?? `row-${idx}`
          const fallbackError = translate('common.formatError')

          // 整体验证（向后兼容）
          const validation = normalizeValidationResult(
            isExtra || isEmpty || !validate ? true : validate(entry.part1, entry.part2),
            fallbackError
          )
          // part1 单独验证
          const validation1 = normalizeValidationResult(
            isExtra || !entry.part1.trim() || !validatePart1 ? true : validatePart1(entry.part1),
            fallbackError
          )
          // part2 单独验证
          const validation2 = normalizeValidationResult(
            isExtra || !entry.part2?.trim() || !validatePart2 ? true : validatePart2(entry.part2),
            fallbackError
          )

          // 使用单独验证优先，如果没有则使用整体验证
          const part1Valid = validatePart1 ? validation1.ok : validation.ok
          const part2Valid = validatePart2 ? validation2.ok : validation.ok
          const part1Error = validatePart1 ? validation1.error : validation.error
          const part2Error = validatePart2 ? validation2.error : validation.error
          const showPart1Error = !isDisabled && !part1Valid
          const showPart2Error = !isDisabled && !part2Valid

          return (
            <div key={rowKey} className="flex items-start space-x-2">
              {isDual || objectMode ? (
                <>
                  <div className="w-1/3">
                    <Input
                      size="sm"
                      fullWidth
                      aria-label={placeholder || title || 'key'}
                      isInvalid={showPart1Error}
                      errorMessage={showPart1Error ? (part1Error ?? fallbackError) : undefined}
                      classNames={inputClassNames}
                      isDisabled={inputDisabled}
                      placeholder={placeholder}
                      value={entry.part1}
                      onValueChange={(v) => handleUpdate(idx, v, entry.part2)}
                    />
                  </div>
                  <span className="mx-1 leading-8">:</span>
                  <div className="flex-1">
                    <Input
                      size="sm"
                      fullWidth
                      aria-label={part2Placeholder || title || 'value'}
                      isInvalid={showPart2Error}
                      errorMessage={showPart2Error ? (part2Error ?? fallbackError) : undefined}
                      classNames={inputClassNames}
                      isDisabled={inputDisabled}
                      placeholder={part2Placeholder}
                      value={entry.part2 || ''}
                      onValueChange={(v) => handleUpdate(idx, entry.part1, v)}
                    />
                  </div>
                </>
              ) : (
                <div className="flex-1 min-w-0">
                  <Input
                    size="sm"
                    fullWidth
                    aria-label={placeholder || title || 'item'}
                    isInvalid={showPart1Error}
                    errorMessage={showPart1Error ? (part1Error ?? fallbackError) : undefined}
                    classNames={inputClassNames}
                    isDisabled={inputDisabled}
                    placeholder={placeholder}
                    value={entry.part1}
                    onValueChange={(v) => handleUpdate(idx, v)}
                  />
                </div>
              )}
              {idx < processedItems.length && !inputDisabled && (
                <Button
                  isIconOnly
                  size="sm"
                  variant="flat"
                  color="danger"
                  aria-label={translate('common.delete')}
                  title={translate('common.delete')}
                  onPress={() => handleUpdate(idx, '', '')}
                >
                  <Trash2 className="text-[14px]" />
                </Button>
              )}
            </div>
          )
        })}
      </div>
      {divider && <Divider className="mt-2 mb-2 bg-default-200/50 dark:bg-white/[0.06]" />}
    </>
  )
}

export default EditableList
