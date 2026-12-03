"use client"

import { Fragment, createElement, useEffect, useRef, useState } from "react"

/**
 * Hook d'interpolation numérique douce (Smooth Count-Up)
 * Utilise requestAnimationFrame et la courbe d'amorti easeOutQuart : 1 - (1 - t)^4
 * Maintient 60 FPS sans à-coup pour les KPI financiers et les pourcentages.
 *
 * @param targetValue Valeur numérique cible à atteindre
 * @param duration Durée de l'animation en millisecondes (défaut : 420 ms)
 * @returns Valeur animée interpolée (entier)
 */
export function useAnimatedNumber(targetValue: number, duration = 420): number {
  const numericTarget = Math.round(Number(targetValue) || 0)
  const [currentValue, setCurrentValue] = useState<number>(numericTarget)
  const prevValueRef = useRef<number>(numericTarget)
  const animFrameRef = useRef<number | null>(null)

  useEffect(() => {
    const startValue = prevValueRef.current
    const endValue = numericTarget

    if (startValue === endValue) {
      setCurrentValue(endValue)
      return
    }

    // Sécurité pour environnements sans requestAnimationFrame (SSR, Tests)
    if (
      typeof window === "undefined" ||
      typeof requestAnimationFrame === "undefined" ||
      process.env.NODE_ENV === "test"
    ) {
      setCurrentValue(endValue)
      prevValueRef.current = endValue
      return
    }

    const startTime = performance.now()

    const animate = (currentTime: number) => {
      const elapsed = currentTime - startTime
      const progress = Math.min(elapsed / Math.max(duration, 1), 1)

      // Courbe d'amorti easeOutQuart : 1 - Math.pow(1 - progress, 4)
      const easeProgress = 1 - Math.pow(1 - progress, 4)
      const nextValue = Math.round(startValue + (endValue - startValue) * easeProgress)

      setCurrentValue(nextValue)

      if (progress < 1) {
        animFrameRef.current = requestAnimationFrame(animate)
      } else {
        prevValueRef.current = endValue
        setCurrentValue(endValue)
        animFrameRef.current = null
      }
    }

    animFrameRef.current = requestAnimationFrame(animate)

    return () => {
      if (animFrameRef.current !== null) {
        cancelAnimationFrame(animFrameRef.current)
      }
      prevValueRef.current = endValue
    }
  }, [numericTarget, duration])

  return currentValue
}

export interface AnimatedNumberProps {
  value: number
  duration?: number
  formatter?: (val: number) => string
}

/**
 * Composant pur d'affichage animé sans violation possible des règles des Hooks
 * dans les boucles `.map()` ou rendus conditionnels.
 */
export function AnimatedNumber({
  value,
  duration = 420,
  formatter,
}: AnimatedNumberProps) {
  const animated = useAnimatedNumber(value, duration)
  return createElement(Fragment, null, formatter ? formatter(animated) : animated)
}

