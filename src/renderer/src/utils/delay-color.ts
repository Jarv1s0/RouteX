import { NEUTRAL_CHIP_CLASSNAME } from './proxy-colors'

export interface DelayThresholds {
  good: number
  fair: number
}

export type DelayLevel = 'unknown' | 'timeout' | 'good' | 'fair' | 'poor'

export function resolveDelayLevel(
  delay: number | null | undefined,
  thresholds: DelayThresholds
): DelayLevel {
  if (delay === undefined || delay === null || delay < 0) return 'unknown'
  if (delay === 0) return 'timeout'
  if (delay < thresholds.good) return 'good'
  if (delay < thresholds.fair) return 'fair'
  return 'poor'
}

export function getDelayColorClass(
  delay: number | null | undefined,
  thresholds: DelayThresholds,
  unknownClass = 'text-foreground/65'
): string {
  switch (resolveDelayLevel(delay, thresholds)) {
    case 'unknown':
      return unknownClass
    case 'good':
      return 'text-success'
    case 'fair':
      return 'text-warning'
    case 'timeout':
    case 'poor':
      return 'text-danger'
  }
}

export function getDelayColor(
  delay: number | null | undefined,
  thresholds: DelayThresholds
): 'primary' | 'success' | 'warning' | 'danger' {
  switch (resolveDelayLevel(delay, thresholds)) {
    case 'unknown':
      return 'primary'
    case 'good':
      return 'success'
    case 'fair':
      return 'warning'
    case 'timeout':
    case 'poor':
      return 'danger'
  }
}

export function getBoundedDelayColor(
  delay: number | undefined,
  goodLimit: number,
  fairLimit: number
): 'success' | 'warning' | 'danger' | 'default' {
  switch (resolveDelayLevel(delay, { good: goodLimit, fair: fairLimit })) {
    case 'unknown':
      return 'default'
    case 'good':
      return 'success'
    case 'fair':
      return 'warning'
    case 'timeout':
    case 'poor':
      return 'danger'
  }
}

export function getBoundedDelayChipClassName(
  delay: number | undefined,
  goodLimit: number,
  fairLimit: number
): string {
  return getBoundedDelayColor(delay, goodLimit, fairLimit) === 'default'
    ? NEUTRAL_CHIP_CLASSNAME
    : ''
}
