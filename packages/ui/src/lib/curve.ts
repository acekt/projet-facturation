/**
 * Courbe douce qui passe par chaque valeur, de gauche à droite. Les tangentes horizontales évitent d'inventer un creux ou une
 * bosse entre deux points. `top` et `bottom` : hauteurs de la plus grande et de la plus petite valeur.
 */
export function curvePath(values: readonly number[], width: number, top: number, bottom: number): { line: string; lastY: number } {
  const low = Math.min(...values)
  const range = Math.max(...values) - low || 1
  const points = values.map((value, index) => [(index / Math.max(1, values.length - 1)) * width, bottom - ((value - low) / range) * (bottom - top)] as const)
  const line = points
    .map(([x, y], index) => {
      if (index === 0) return `M${x.toFixed(1)} ${y.toFixed(1)}`
      const [fromX, fromY] = points[index - 1]
      const middle = ((fromX + x) / 2).toFixed(1)
      return `C${middle} ${fromY.toFixed(1)} ${middle} ${y.toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)}`
    })
    .join('')
  return { line, lastY: points[points.length - 1]?.[1] ?? bottom }
}
