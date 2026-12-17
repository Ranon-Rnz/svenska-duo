import type { HTMLAttributes, ReactNode } from 'react'
import { cn } from '../utils/cn'

export interface DuoCardProps extends HTMLAttributes<HTMLDivElement> {
  elevated?: boolean
  children: ReactNode
}

export function DuoCard({
  elevated = false,
  className,
  children,
  ...props
}: DuoCardProps) {
  return (
    <div
      className={cn(
        'rounded-2xl border-2 border-border-light bg-card-light p-4 dark:border-border-dark dark:bg-card-dark',
        elevated && 'border-b-4',
        className,
      )}
      {...props}
    >
      {children}
    </div>
  )
}
