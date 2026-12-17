import type { WordMasteryBucket } from '../../core/types/domain'
import { ProgressBar } from './ProgressBar'

export interface MasteryBarProps {
  strengthPercent: number
  bucket: WordMasteryBucket
  label?: string
}

const BUCKET_TONE: Record<WordMasteryBucket, 'blue' | 'gold' | 'red' | 'green'> = {
  new: 'blue',
  learning: 'gold',
  weak: 'red',
  mastered: 'green',
}

export function MasteryBar({ strengthPercent, bucket, label }: MasteryBarProps) {
  return (
    <div className="flex items-center gap-2">
      <div className="w-20">
        <ProgressBar
          value={strengthPercent}
          max={100}
          tone={BUCKET_TONE[bucket]}
          heightClass="h-2.5"
          label={label}
        />
      </div>
      <span className="w-8 text-right text-xs font-bold tabular-nums text-[#777777] dark:text-[#AFAFAF]">
        {strengthPercent}%
      </span>
    </div>
  )
}
