import * as React from 'react'
import { Slot } from '@radix-ui/react-slot'
import { cva, type VariantProps } from 'class-variance-authority'

import { cn } from '@workspace/ui/lib/utils'

const buttonVariants = cva(
  "inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-lg text-sm font-semibold whitespace-nowrap transition-[background-color,border-color,box-shadow,color,scale] duration-150 active:scale-[.97] motion-reduce:active:scale-100 disabled:pointer-events-none disabled:opacity-50 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring aria-invalid:border-destructive aria-invalid:ring-4 aria-invalid:ring-destructive/16 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4.5",
  {
    variants: {
      variant: {
        default:
          'bg-primary text-primary-foreground shadow-[inset_0_1px_0_rgba(255,255,255,.22),0_10px_20px_-10px_rgba(20,80,245,.75)] hover:bg-primary-hover',
        /** Le seul bouton jaune de l'écran : créer un document. */
        soleil:
          'bg-soleil text-nuit shadow-[inset_0_1px_0_rgba(255,255,255,.55),0_12px_24px_-12px_rgba(255,197,49,.8)] hover:bg-soleil-hover',
        success:
          'bg-accent text-accent-foreground shadow-[inset_0_1px_0_rgba(255,255,255,.22),0_10px_20px_-10px_rgba(10,122,109,.7)] hover:bg-accent-hover',
        destructive:
          'bg-destructive text-destructive-foreground shadow-[inset_0_1px_0_rgba(255,255,255,.2),0_10px_20px_-10px_rgba(213,52,58,.65)] hover:bg-destructive-hover',
        outline: 'border border-border bg-card text-foreground shadow-xs hover:border-input hover:bg-surface-hover',
        secondary: 'bg-secondary text-secondary-foreground hover:bg-border',
        /** Action répétée dans une liste. */
        soft: 'bg-primary-light text-primary hover:shadow-[inset_0_0_0_1px_var(--primary)]',
        ghost: 'text-foreground hover:bg-primary-light hover:text-primary',
        link: 'text-primary underline-offset-4 hover:underline active:scale-100',
        /** Sur la photo. */
        glass: 'glass glass-hover',
        white: 'bg-white text-nuit shadow-[0_12px_26px_-12px_rgba(0,0,0,.5)] hover:bg-[#eaf0ff]',
        'primary-shadow':
          'bg-primary text-primary-foreground shadow-[inset_0_1px_0_rgba(255,255,255,.22),0_10px_20px_-10px_rgba(20,80,245,.75)] hover:bg-primary-hover',
      },
      size: {
        default: 'h-(--commande) px-4.5 has-[>svg]:px-4',
        sm: "h-[calc(var(--commande)_-_--spacing(1))] gap-1.5 rounded-md px-3.5 has-[>svg]:px-3 [&_svg:not([class*='size-'])]:size-4",
        lg: 'h-11 px-6 text-base has-[>svg]:px-5',
        icon: 'size-(--commande)',
        'icon-sm': "size-[calc(var(--commande)_-_--spacing(1))] rounded-md [&_svg:not([class*='size-'])]:size-4",
        'icon-lg': 'size-11',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
)

function Button({
  className,
  variant,
  size,
  asChild = false,
  ...props
}: React.ComponentProps<'button'> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
  }) {
  const Comp = asChild ? Slot : 'button'

  return (
    <Comp
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
