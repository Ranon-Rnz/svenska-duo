import { cn } from '../utils/cn'

export interface ChoiceChipsProps<T extends string> {
  label: string
  options: ReadonlyArray<{ id: T; label: string }>
  value: T
  onChange: (value: T) => void
}

export function ChoiceChips<T extends string>({
  label,
  options,
  value,
  onChange,
}: ChoiceChipsProps<T>) {
  return (
    <fieldset className="min-w-0 space-y-2">
      <legend className="text-xs font-extrabold tracking-wide text-[#777777] uppercase dark:text-[#AFAFAF]">
        {label}
      </legend>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => (
          <button
            key={option.id}
            type="button"
            aria-pressed={option.id === value}
            onClick={() => onChange(option.id)}
            className={cn(
              'min-h-[44px] min-w-[44px] rounded-xl border-2 px-3.5 text-sm font-extrabold select-none transition-colors',
              option.id === value
                ? 'border-duo-blue bg-duo-blue/15 text-duo-blue'
                : 'border-border-light bg-card-light text-[#777777] dark:border-border-dark dark:bg-card-dark dark:text-[#AFAFAF]',
            )}
          >
            {option.label}
          </button>
        ))}
      </div>
    </fieldset>
  )
}
