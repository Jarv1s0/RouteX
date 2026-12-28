import { memo } from 'react'
import CountryFlag from '@renderer/components/base/country-flag'
import { normalizeNodeName } from '@renderer/utils/flags'

interface FlaggedNameProps {
  name: string
  className?: string
  labelClassName?: string
  showFlag?: boolean
  title?: string
}

const FlaggedName = memo(function FlaggedName({
  name,
  className = '',
  labelClassName = '',
  showFlag = true,
  title
}: FlaggedNameProps) {
  const { label, flag } = normalizeNodeName(name)

  return (
    <span className={`inline-flex min-w-0 items-center gap-1 ${className}`} title={title}>
      {showFlag && <CountryFlag flag={flag} />}
      <span className={`min-w-0 truncate ${labelClassName}`}>{label}</span>
    </span>
  )
})

export default FlaggedName
