import * as React from 'react'

import { cn } from '@workspace/ui/lib/utils'
import avion from '../assets/illustrations/avion.webp'
import badge from '../assets/illustrations/badge.webp'
import bouclier from '../assets/illustrations/bouclier.webp'
import boutique from '../assets/illustrations/boutique.webp'
import carton from '../assets/illustrations/carton.webp'
import cloche from '../assets/illustrations/cloche.webp'
import facture from '../assets/illustrations/facture.webp'
import jour from '../assets/illustrations/jour.webp'
import loupe from '../assets/illustrations/loupe.webp'
import matin from '../assets/illustrations/matin.webp'
import nuit from '../assets/illustrations/nuit.webp'
import outils from '../assets/illustrations/outils.webp'
import pieces from '../assets/illustrations/pieces.webp'
import robot from '../assets/illustrations/robot.webp'

/** Next donne un objet `{ src }`, Vite (tests) donne directement l'adresse. */
type ImportedImage = string | { src: string }
const addressOf = (image: ImportedImage) => (typeof image === 'string' ? image : image.src)

/** Objets 3D du design, un par rubrique : largeur et hauteur réelles, pour réserver la place avant le chargement. */
const OBJECTS = {
  avion: { image: avion as ImportedImage, width: 420, height: 337 },
  badge: { image: badge as ImportedImage, width: 359, height: 420 },
  bouclier: { image: bouclier as ImportedImage, width: 335, height: 420 },
  boutique: { image: boutique as ImportedImage, width: 420, height: 371 },
  carton: { image: carton as ImportedImage, width: 420, height: 390 },
  cloche: { image: cloche as ImportedImage, width: 396, height: 420 },
  facture: { image: facture as ImportedImage, width: 912, height: 818 },
  loupe: { image: loupe as ImportedImage, width: 420, height: 418 },
  outils: { image: outils as ImportedImage, width: 373, height: 420 },
  pieces: { image: pieces as ImportedImage, width: 420, height: 274 },
  robot: { image: robot as ImportedImage, width: 681, height: 760 },
} as const

export type IllustrationName = keyof typeof OBJECTS

/** Photos de Libreville, embarquées. Auteur et licence : écran « À propos » (CC BY-SA 4.0). */
export const PHOTOS = {
  nuit: { src: addressOf(nuit as ImportedImage), position: '50% 66%' },
  matin: { src: addressOf(matin as ImportedImage), position: '60% 52%' },
  jour: { src: addressOf(jour as ImportedImage), position: '40% 30%' },
} as const

export type PhotoName = keyof typeof PHOTOS

interface IllustrationProps extends Omit<React.ComponentProps<'img'>, 'src' | 'alt' | 'width' | 'height'> {
  name: IllustrationName
}

/** Image décorative : ignorée par les lecteurs d'écran, le texte voisin dit déjà tout. */
export function Illustration({ name, className, ...props }: IllustrationProps) {
  const { image, width, height } = OBJECTS[name]
  return (
    <img
      src={addressOf(image)}
      width={width}
      height={height}
      alt=""
      aria-hidden="true"
      draggable={false}
      decoding="async"
      className={cn(
        'pointer-events-none select-none object-contain drop-shadow-[0_14px_16px_rgba(9,24,66,0.22)]',
        className,
      )}
      {...props}
    />
  )
}
