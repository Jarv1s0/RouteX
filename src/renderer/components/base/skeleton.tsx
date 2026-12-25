import { Card, CardBody, Skeleton } from '@heroui/react'
import { CARD_STYLES } from '@renderer/utils/card-styles'

export const ProxyCardSkeleton: React.FC = () => {
  return (
    <Card className={`${CARD_STYLES.PROXY_ITEM_CARD} w-full border antialiased`} shadow="none" radius="lg">
      <CardBody className="w-full px-4 py-3 flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 flex-1 min-w-0">
            <Skeleton className="w-7 h-7 rounded-xl shrink-0" />
            <Skeleton className="w-28 h-5 rounded-md" />
          </div>
          <Skeleton className="w-12 h-5 rounded-md shrink-0" />
        </div>
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-1.5">
            <Skeleton className="w-1.5 h-1.5 rounded-full" />
            <Skeleton className="w-10 h-3.5 rounded-md" />
          </div>
          <div className="flex items-center gap-1.5">
            <Skeleton className="w-3.5 h-3.5 rounded-full" />
            <Skeleton className="w-20 h-3.5 rounded-md" />
          </div>
        </div>
      </CardBody>
    </Card>
  )
}
