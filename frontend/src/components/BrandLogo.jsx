import { useId } from 'react'

export default function BrandLogo({ className = 'w-8 h-8', title = 'Reservas de Turnos' }) {
  const uid = useId().replace(/:/g, '')
  const bgId = `brand-bg-${uid}`
  const checkId = `brand-check-${uid}`

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      fill="none"
      className={className}
      role="img"
      aria-label={title}
    >
      <defs>
        <linearGradient id={bgId} x1="6" y1="4" x2="58" y2="60" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#3B82F6" />
          <stop offset="100%" stopColor="#1D4ED8" />
        </linearGradient>
        <linearGradient id={checkId} x1="22" y1="33" x2="42" y2="46" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#10B981" />
          <stop offset="100%" stopColor="#059669" />
        </linearGradient>
      </defs>

      <rect x="2" y="2" width="60" height="60" rx="16" fill={`url(#${bgId})`} />
      <rect x="3" y="3" width="58" height="58" rx="15" stroke="#93C5FD" strokeOpacity="0.35" strokeWidth="1.5" />

      <rect x="13" y="18" width="38" height="34" rx="7" fill="#FFFFFF" />
      <path d="M13 25C13 21.134 16.134 18 20 18H44C47.866 18 51 21.134 51 25V27H13V25Z" fill="#DBEAFE" />

      <rect x="21.5" y="11.5" width="5" height="11" rx="2.5" fill="#EFF6FF" stroke="#1D4ED8" strokeWidth="1.5" />
      <rect x="37.5" y="11.5" width="5" height="11" rx="2.5" fill="#EFF6FF" stroke="#1D4ED8" strokeWidth="1.5" />

      <path
        d="M22.5 39.5L29 45.5L42 33"
        stroke={`url(#${checkId})`}
        strokeWidth="5.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}
