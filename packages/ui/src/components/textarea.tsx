import * as React from 'react'

import { cn } from '@workspace/ui/lib/utils'

function Textarea({ className, ...props }: React.ComponentProps<'textarea'>) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        'flex field-sizing-content min-h-20 w-full rounded-lg px-3.5 py-2.5 disabled:cursor-not-allowed disabled:bg-muted disabled:opacity-60',
        'border border-input bg-card text-sm text-foreground outline-none transition-[border-color,box-shadow] duration-150 placeholder:text-muted-foreground hover:border-slate-400 focus-visible:border-ring focus-visible:ring-4 focus-visible:ring-ring/16 aria-invalid:border-destructive aria-invalid:ring-4 aria-invalid:ring-destructive/16',
        className,
      )}
      {...props}
    />
  )
}

export { Textarea }
