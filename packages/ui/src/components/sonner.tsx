'use client'

import { Check, Info, Loader2, TriangleAlert, X } from 'lucide-react'
import { Toaster as Sonner, type ToasterProps } from 'sonner'

import { IconBubble } from '@workspace/ui/components/icon-tile'

const ICONS: ToasterProps['icons'] = {
  success: <IconBubble icon={Check} tone="turquoise" />,
  error: <IconBubble icon={X} tone="corail" />,
  warning: <IconBubble icon={TriangleAlert} tone="ambre" />,
  info: <IconBubble icon={Info} tone="royal" />,
  loading: (
    <IconBubble tone="royal">
      <Loader2 className="animate-spin" />
    </IconBubble>
  ),
}

/** Messages en bas à droite. Leur habillage est dans `theme.css` : les règles de Sonner l'emportent sur des classes. */
export function Toaster(props: ToasterProps) {
  return <Sonner position="bottom-right" offset={20} duration={4000} closeButton icons={ICONS} {...props} />
}
