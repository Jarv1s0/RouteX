import React from 'react'

interface ModalFormFieldProps {
  label: React.ReactNode
  hint?: React.ReactNode
  className?: string
  children: React.ReactNode
}

export const ModalFormField: React.FC<ModalFormFieldProps> = ({
  label,
  hint,
  className,
  children
}) => {
  return (
    <div className={['flex flex-col gap-1.5', className].filter(Boolean).join(' ')}>
      <label className="text-xs font-semibold text-foreground/85">
        {label}
        {hint && (
          <>
            {' · '}
            <span className="font-normal text-foreground/70">{hint}</span>
          </>
        )}
      </label>
      {children}
    </div>
  )
}

export default ModalFormField
