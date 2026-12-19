export function SwedishFlagIcon({
  className = 'h-6 w-8',
  bordered = false,
}: {
  className?: string
  bordered?: boolean
}) {
  return (
    <svg
      viewBox="0 0 32 22"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect x="0.5" y="0.5" width="31" height="21" rx="4.5" fill="#006AA7" />
      <rect x="9" y="0.5" width="4.4" height="21" fill="#FECC02" />
      <rect x="0.5" y="8.8" width="31" height="4.4" fill="#FECC02" />
      {bordered && (
        <rect
          x="0.5"
          y="0.5"
          width="31"
          height="21"
          rx="4.5"
          stroke="currentColor"
          strokeOpacity="0.2"
        />
      )}
    </svg>
  )
}
