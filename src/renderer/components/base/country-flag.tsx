interface CountryFlagProps {
  flag: string
  size?: 'sm' | 'md' | 'lg'
}

const FLAG_SIZE_CLASS = {
  sm: 'h-4 w-[18px] text-[13px]',
  md: 'h-5 w-5 text-[16px]',
  lg: 'h-6 w-6 text-[19px]'
} as const

export default function CountryFlag({ flag, size = 'sm' }: CountryFlagProps) {
  if (!flag) return null

  return (
    <span
      aria-hidden="true"
      className={`flag-emoji inline-flex shrink-0 items-center justify-center leading-none ${FLAG_SIZE_CLASS[size]}`}
    >
      {flag}
    </span>
  )
}
