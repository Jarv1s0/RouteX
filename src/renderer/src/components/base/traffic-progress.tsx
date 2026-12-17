import React, { useMemo } from 'react'

interface Props {
  value: number // 0-100
  isActive?: boolean // 是否选中状态
  className?: string
}

const TrafficProgress: React.FC<Props> = ({ value, isActive = false, className = '' }) => {
  // 根据使用量返回颜色
  const getColor = useMemo(() => {
    if (isActive) {
      if (value >= 90) return 'bg-danger'
      if (value >= 70) return 'bg-warning'
      return 'bg-primary'
    }
    if (value < 70) return 'bg-success'
    if (value < 90) return 'bg-warning'
    return 'bg-danger'
  }, [value, isActive])

  return (
    <div
      className={`w-full h-1 bg-default-200 dark:bg-white/[0.075] rounded-full overflow-hidden ${className}`}
    >
      <div
        className={`h-full rounded-full transition-all duration-500 ease-out ${getColor}`}
        style={{ width: `${Math.min(100, Math.max(0, value))}%` }}
      />
    </div>
  )
}

export default TrafficProgress
