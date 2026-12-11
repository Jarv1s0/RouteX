interface CountryFlagProps {
  flag: string
}

export default function CountryFlag({ flag }: CountryFlagProps) {
  if (!flag) return null

  return (
    <span
      aria-hidden="true"
      className="flag-emoji inline-flex h-4 w-[18px] shrink-0 items-center justify-center text-[13px] leading-none"
    >
      {flag}
    </span>
  )
}
