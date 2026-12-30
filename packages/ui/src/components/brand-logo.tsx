import * as React from 'react'

import { cn } from '@workspace/ui/lib/utils'

/** Le document et son sceau. `seal` : couleur du fond derrière le sceau, pour le détacher proprement. */
export function BrandMark({ className, seal = '#0c1d50' }: { className?: string; seal?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 48 48" fill="none" className={cn('size-8 shrink-0', className)}>
      <path
        d="M12 4.5h16.5L39 15v21.5a6 6 0 0 1-6 6H12a6 6 0 0 1-6-6v-26a6 6 0 0 1 6-6z"
        fill="currentColor"
        fillOpacity=".12"
        stroke="currentColor"
        strokeWidth="3.4"
        strokeLinejoin="round"
      />
      <path d="M28 5v7a4 4 0 0 0 4 4h7" stroke="currentColor" strokeWidth="3.4" strokeLinejoin="round" />
      <path d="M14 16h7M14 23.5h12M14 31h7" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" />
      <circle cx="35" cy="35" r="11" fill="#12c2b0" stroke={seal} strokeWidth="3.2" />
      <path d="M30.2 35.2l3.4 3.4 6.2-6.8" stroke="#fff" strokeWidth="3.3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export function BrandLogo({
  className,
  markClassName,
  seal,
  suffix,
}: {
  className?: string
  markClassName?: string
  seal?: string
  /** Étiquette après le nom : « Hub » sur la console. */
  suffix?: string
}) {
  return (
    <span className={cn('inline-flex items-center gap-2.5 text-[22.5px] font-bold tracking-[-0.025em]', className)}>
      <BrandMark className={markClassName} seal={seal} />
      <span translate="no">Facturier</span>
      {suffix && (
        <span className="rounded-[7px] bg-white px-[7px] py-0.5 text-[12.5px] font-bold tracking-normal text-nuit">{suffix}</span>
      )}
    </span>
  )
}
