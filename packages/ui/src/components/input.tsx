import * as React from 'react'

import { cn } from '@workspace/ui/lib/utils'

function Input({ className, type, ...props }: React.ComponentProps<'input'>) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        'h-(--commande) w-full min-w-0 rounded-lg px-3.5 py-1 placeholder:font-sans placeholder:normal-case file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-muted disabled:opacity-60',
        'border border-input bg-card text-sm text-foreground outline-none transition-[border-color,box-shadow] duration-150 placeholder:text-muted-foreground hover:border-slate-400 focus-visible:border-ring focus-visible:ring-4 focus-visible:ring-ring/16 aria-invalid:border-destructive aria-invalid:ring-4 aria-invalid:ring-destructive/16',
        className,
      )}
      {...props}
    />
  )
}

export { Input }
