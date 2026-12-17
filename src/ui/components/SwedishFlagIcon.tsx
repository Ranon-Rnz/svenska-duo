export function SwedishFlagIcon({ className = 'h-6 w-8' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 22"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect x="0.5" y="0.5" width="31" height="21" rx="4.5" fill="#006AA7" />
      <rect x="9" y="1" width="4.2" height="20" fill="#FECC02" />
      <rect x="1" y="8.9" width="30" height="4.2" fill="#FECC02" />
      <rect
        x="0.5"
        y="0.5"
        width="31"
        height="21"
        rx="4.5"
        stroke="currentColor"
        strokeOpacity="0.2"
      />
    </svg>
  )
}
