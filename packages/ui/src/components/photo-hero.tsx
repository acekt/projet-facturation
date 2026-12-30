'use client'

import * as React from 'react'
import { Check, ChevronDown, Clock, MapPin, Moon, Sun, Sunrise } from 'lucide-react'

import { cn } from '@workspace/ui/lib/utils'
import { Popover, PopoverContent, PopoverTrigger } from '@workspace/ui/components/popover'
import { PopoverChoice, PopoverHeading } from '@workspace/ui/components/popover-parts'
import { PHOTOS, type PhotoName } from '@workspace/ui/components/illustration'

export type HeroChoice = 'auto' | PhotoName

const STORAGE_KEY = 'facturier:hero-light'
/** Hauteur avant la première mesure, celle d'une fenêtre courante. */
const HERO_FALLBACK_HEIGHT = 321
/** La plaque des chiffres mord d'autant sur la photo. */
const SLAB_OVERLAP = 64
const CHOICES: readonly HeroChoice[] = ['auto', 'nuit', 'matin', 'jour']

/** Matin de 6 h à 11 h, journée jusqu'à 18 h, nuit ensuite. */
export function photoForHour(hour: number): PhotoName {
  if (hour >= 6 && hour < 11) return 'matin'
  if (hour >= 11 && hour < 18) return 'jour'
  return 'nuit'
}

/** « Bonsoir » à partir de 18 h. */
export function greetingForHour(hour: number): 'Bonjour' | 'Bonsoir' {
  return hour >= 18 || hour < 5 ? 'Bonsoir' : 'Bonjour'
}

/** Heure du poste, relue toutes les 30 secondes. Nulle au premier rendu : le serveur n'a pas la même. */
function useClock(): Date | null {
  const [now, setNow] = React.useState<Date | null>(null)
  React.useEffect(() => {
    const read = () => setNow(new Date())
    read()
    const timer = window.setInterval(read, 30_000)
    return () => window.clearInterval(timer)
  }, [])
  return now
}

interface HeroLight {
  choice: HeroChoice
  setChoice: (choice: HeroChoice) => void
  /** Nulle tant que l'heure du poste n'est pas lue. */
  photo: PhotoName | null
  greeting: 'Bonjour' | 'Bonsoir'
  /** Hauteur de la photo : du haut de la page jusque sous la plaque des chiffres. */
  height: number
  setHeight: (height: number) => void
}

const HeroLightContext = React.createContext<HeroLight | null>(null)

/** À part de la photo elle-même : la coque lit cette demande sans se redessiner quand la hauteur change. */
const PhotoRequestContext = React.createContext<{
  requested: boolean
  setRequested: (requested: boolean) => void
  refused: boolean
  setRefused: (refused: boolean) => void
}>({
  requested: false,
  setRequested: () => {},
  refused: false,
  setRefused: () => {},
})

/** Vrai tant qu'une page posée sur la photo (`PhotoPage`) est affichée : la coque dessine alors la photo derrière elle. */
export function usePhotoRequested(): boolean {
  return React.useContext(PhotoRequestContext).requested
}

/** Vrai tant qu'un écran sans photo (page introuvable, erreur) remplace une page qui en a une. */
export function usePhotoRefused(): boolean {
  return React.useContext(PhotoRequestContext).refused
}

/** À poser dans un écran d'état : la coque retire la photo, dont il ne restait qu'une bande derrière la barre du haut. */
export function NoPhoto() {
  const { setRefused } = React.useContext(PhotoRequestContext)
  React.useLayoutEffect(() => {
    setRefused(true)
    return () => setRefused(false)
  }, [setRefused])
  return null
}

/** Photo du moment, partagée entre la coque (photo, barre du haut) et la page d'accueil (texte, chiffres). */
export function HeroLightProvider({ children }: { children: React.ReactNode }) {
  // Seule l'heure pleine est retenue : l'application ne se redessine pas à chaque minute.
  const hour = useHour()
  const [choice, setChoiceState] = React.useState<HeroChoice>('auto')
  const [height, setHeight] = React.useState(HERO_FALLBACK_HEIGHT)
  const [requested, setRequested] = React.useState(false)
  const [refused, setRefused] = React.useState(false)
  const request = React.useMemo(() => ({ requested, setRequested, refused, setRefused }), [requested, refused])

  React.useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY) as HeroChoice | null
      if (saved && CHOICES.includes(saved)) setChoiceState(saved)
    } catch {
      // Stockage local indisponible : la photo suit l'heure.
    }
  }, [])

  const setChoice = React.useCallback((next: HeroChoice) => {
    setChoiceState(next)
    try {
      window.localStorage.setItem(STORAGE_KEY, next)
    } catch {
      // Le choix vaut alors jusqu'à la fermeture.
    }
  }, [])

  const value = React.useMemo<HeroLight>(
    () => ({
      choice,
      setChoice,
      photo: hour === null ? null : choice === 'auto' ? photoForHour(hour) : choice,
      greeting: hour === null ? 'Bonjour' : greetingForHour(hour),
      height,
      setHeight,
    }),
    [hour, choice, setChoice, height],
  )
  return (
    <PhotoRequestContext.Provider value={request}>
      <HeroLightContext.Provider value={value}>{children}</HeroLightContext.Provider>
    </PhotoRequestContext.Provider>
  )
}

function useHour(): number | null {
  const [hour, setHour] = React.useState<number | null>(null)
  React.useEffect(() => {
    const read = () => setHour(new Date().getHours())
    read()
    const timer = window.setInterval(read, 30_000)
    return () => window.clearInterval(timer)
  }, [])
  return hour
}

export function useHeroLight(): HeroLight {
  const value = React.useContext(HeroLightContext)
  if (!value) throw new Error('useHeroLight doit être appelé sous HeroLightProvider')
  return value
}

/** Verres teintés, sans flou du fond : sans carte graphique, ce flou ralentissait l'accueil pendant 4 à 5 secondes. */
const NIGHT_GLASS = { '--verre': 'rgba(50,60,102,.76)', '--verre-survol': 'rgba(76,88,138,.82)' }
/** Photos claires : un verre bleu nuit, sinon le texte blanc des boutons se perd dans le ciel. */
const DAY_GLASS = { '--verre': 'rgba(9,30,100,.62)', '--verre-survol': 'rgba(9,30,100,.76)' }

export function glassFor(photo: PhotoName | null): React.CSSProperties {
  return (photo === 'matin' || photo === 'jour' ? DAY_GLASS : NIGHT_GLASS) as React.CSSProperties
}

/**
 * Photo de Libreville et ses voiles : le texte blanc garde un contraste suffisant sur les trois photos.
 * À poser dans un parent `@container/hero` : le voile change de sens quand la page est étroite.
 */
export function PhotoBackdrop({
  photo,
  height,
  className,
}: {
  photo: PhotoName | null
  /** Absente : la photo remplit son parent. */
  height?: number
  className?: string
}) {
  // La photo précédente reste dessous le temps du fondu.
  const [layers, setLayers] = React.useState<PhotoName[]>(photo ? [photo] : [])
  React.useEffect(() => {
    if (!photo) return
    setLayers((current) => (current.at(-1) === photo ? current : [...current.slice(-1), photo]))
  }, [photo])

  return (
    <div
      aria-hidden="true"
      className={cn('absolute inset-x-0 top-0 overflow-hidden bg-[#0a1c52]', height === undefined && 'bottom-0', className)}
      style={{ height }}
    >
      {layers.map((name) => (
        <img
          key={name}
          src={PHOTOS[name].src}
          alt=""
          draggable={false}
          className="absolute inset-0 size-full animate-in object-cover duration-700 fade-in"
          style={{ objectPosition: PHOTOS[name].position }}
        />
      ))}
      <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(5,18,62,.60)_0%,rgba(5,18,62,.74)_60%,rgba(5,18,62,.80)_100%)] @min-[650px]/hero:bg-[linear-gradient(90deg,rgba(5,16,52,.88)_0%,rgba(5,16,52,.72)_26%,rgba(5,16,52,.22)_52%,rgba(5,16,52,0)_72%),linear-gradient(180deg,rgba(5,16,52,.46)_0%,rgba(5,16,52,0)_32%)]" />
    </div>
  )
}

/**
 * Page posée sur la photo (accueil, fiche client) : le bloc de texte, puis la plaque des chiffres à cheval sur la photo.
 * La photo, dessinée par la coque, reste en place derrière la barre du haut pendant que le contenu défile.
 */
export function PhotoPage({
  hero,
  slab,
  children,
  className,
}: {
  hero: React.ReactNode
  slab: React.ReactNode
  children?: React.ReactNode
  className?: string
}) {
  const { setHeight } = useHeroLight()
  const { setRequested } = React.useContext(PhotoRequestContext)
  const scrollRef = React.useRef<HTMLDivElement>(null)
  const heroRef = React.useRef<HTMLElement>(null)

  React.useLayoutEffect(() => {
    setRequested(true)
    return () => setRequested(false)
  }, [setRequested])

  React.useLayoutEffect(() => {
    const scroll = scrollRef.current
    const block = heroRef.current
    const frame = scroll?.closest<HTMLElement>('[data-hero-frame]')
    if (!scroll || !block || !frame || typeof ResizeObserver === 'undefined') return
    // Le texte passe sur plusieurs lignes dans une fenêtre étroite, un bandeau peut s'ajouter au-dessus : on mesure.
    const measure = () =>
      setHeight(
        Math.round(scroll.getBoundingClientRect().top - frame.getBoundingClientRect().top + block.offsetHeight + SLAB_OVERLAP),
      )
    const observer = new ResizeObserver(measure)
    observer.observe(block)
    observer.observe(scroll)
    return () => observer.disconnect()
  }, [setHeight])

  return (
    <div ref={scrollRef} className={cn('relative flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain', className)}>
      <section ref={heroRef} className="on-photo shrink-0 px-(--page) pt-2 pb-7">
        {hero}
      </section>
      <div className="relative flex-1 pb-8">
        <div aria-hidden="true" className="absolute inset-x-0 bottom-0 bg-background" style={{ top: SLAB_OVERLAP }} />
        <div className="relative px-(--page)">
          {slab}
          {children}
        </div>
      </div>
    </div>
  )
}

const LIGHTS: ReadonlyArray<{ id: HeroChoice; icon: typeof Moon; tone: 'violet' | 'ambre' | 'royal' | 'turquoise'; title: string; hint: string }> = [
  { id: 'auto', icon: Clock, tone: 'turquoise', title: 'Suivre l’heure', hint: 'Change toute seule' },
  { id: 'nuit', icon: Moon, tone: 'violet', title: 'Nuit', hint: 'À partir de 18 h' },
  { id: 'matin', icon: Sunrise, tone: 'ambre', title: 'Matin', hint: 'De 6 h à 11 h' },
  { id: 'jour', icon: Sun, tone: 'royal', title: 'Journée', hint: 'De 11 h à 18 h' },
]

/** « Libreville, 18:42 » : l'heure du poste, et le choix de la photo. */
export function HeroLightPicker({ className }: { className?: string }) {
  const { choice, setChoice } = useHeroLight()
  const now = useClock()
  const [open, setOpen] = React.useState(false)
  const time = now ? new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' }).format(now) : ''
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`Photo de la bannière. Libreville, ${time}`}
          className={cn(
            'glass glass-hover inline-flex h-(--commande) cursor-pointer items-center gap-2 rounded-full px-3.5 text-sm font-semibold transition-colors focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring',
            className,
          )}
        >
          <MapPin className="size-4.5" />
          <span className="tabular-nums">Libreville{time && `, ${time}`}</span>
          <ChevronDown className="size-4" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-79.5 px-2 pt-4 pb-2.5">
        <PopoverHeading className="px-2.5 pb-2" title="La baie de Libreville" hint="La photo suit l’heure de votre poste." />
        {LIGHTS.map((light) => (
          <PopoverChoice
            key={light.id}
            icon={light.icon}
            tone={light.tone}
            title={light.title}
            hint={light.hint}
            aria-pressed={choice === light.id}
            onClick={() => {
              setChoice(light.id)
              setOpen(false)
            }}
            end={choice === light.id ? <Check className="size-4.5 text-primary" /> : undefined}
          />
        ))}
        <p className="mt-2 border-t border-border px-2.5 pt-2.5 text-xs text-muted-foreground">
          Photos&nbsp;: Shirmy25, Wikimedia Commons, CC BY-SA 4.0, retouchées.
        </p>
      </PopoverContent>
    </Popover>
  )
}
