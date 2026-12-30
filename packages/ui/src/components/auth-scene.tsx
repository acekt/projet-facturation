import * as React from 'react'

import { PHOTOS } from '@workspace/ui/components/illustration'
import { cn } from '@workspace/ui/lib/utils'

/**
 * Écrans d'avant l'application (connexion, installation, code de vérification) : Libreville en plein écran, le produit à
 * gauche, le formulaire dans un panneau à droite. Fenêtre étroite : le panneau seul, sur la photo.
 */
export function AuthScene({
  aside,
  illustration,
  children,
  className,
}: {
  aside: React.ReactNode
  /** Objet posé entre la photo et le panneau, qu'il recouvre un peu. */
  illustration?: React.ReactNode
  children: React.ReactNode
  /** Largeur du panneau. */
  className?: string
}) {
  return (
    // `clip` et non `hidden` : placer le curseur dans un champ faisait défiler toute la scène sous le bord de la fenêtre.
    <div className="relative isolate flex h-dvh justify-center overflow-clip bg-[#0b2170]">
      <div aria-hidden="true" className="absolute inset-0 -z-10">
        <img src={PHOTOS.nuit.src} alt="" draggable={false} className="absolute top-0 left-0 h-[114%] w-full max-w-none object-cover object-[30%_0]" />
        <div className="absolute inset-0 bg-[linear-gradient(105deg,rgba(8,28,108,.8)_0%,rgba(8,28,108,.46)_34%,rgba(8,22,80,0)_62%),linear-gradient(0deg,rgba(5,14,46,.72)_0%,rgba(5,14,46,0)_38%)]" />
      </div>
      <div className="on-photo hidden min-h-0 min-w-0 flex-1 flex-col pt-11 pr-10 pb-9 pl-14 min-[59.5rem]:flex">{aside}</div>
      {/* Dans la fenêtre du poste, le panneau commence sous les boutons réduire, agrandir et fermer. */}
      <div className="flex min-h-0 w-full justify-center px-3 pt-[calc(var(--boutons-fenetre,0px)+12px)] pb-3 min-[59.5rem]:w-auto min-[59.5rem]:shrink-0 min-[59.5rem]:pt-[max(24px,calc(var(--boutons-fenetre,0px)+4px))] min-[59.5rem]:pr-6 min-[59.5rem]:pb-6 min-[59.5rem]:pl-2">
        <main
          className={cn(
            'flex min-h-0 w-full max-w-127 animate-in flex-col overflow-y-auto rounded-4xl bg-card text-card-foreground shadow-[0_40px_80px_-30px_rgba(3,10,40,.75)] duration-500 ease-out fade-in-0 slide-in-from-right-7 motion-reduce:animate-none min-[59.5rem]:w-127',
            className,
          )}
        >
          {children}
        </main>
      </div>
      {illustration}
    </div>
  )
}
