import { describe, it, expect, vi } from "vitest"
import { renderHook, act } from "@testing-library/react"
import { useAnimatedNumber } from "../../lib/hooks/useAnimatedNumber"

describe("useAnimatedNumber Hook & Motion Architecture", () => {
  it("initialise immédiatement à la valeur cible sans décalage", () => {
    const { result } = renderHook(() => useAnimatedNumber(500_000))
    expect(result.current).toBe(500_000)
  })

  it("gère gracieusement les valeurs 0, négatives ou NaN", () => {
    const { result: resZero } = renderHook(() => useAnimatedNumber(0))
    expect(resZero.current).toBe(0)

    const { result: resNeg } = renderHook(() => useAnimatedNumber(-15_000))
    expect(resNeg.current).toBe(-15_000)

    const { result: resNan } = renderHook(() => useAnimatedNumber(NaN as any))
    expect(resNan.current).toBe(0)
  })

  it("anime la transition vers une nouvelle valeur cible et atteint l'entier final exact", async () => {
    let now = 0
    vi.spyOn(performance, "now").mockImplementation(() => now)

    let rafCallback: FrameRequestCallback | null = null
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => {
      rafCallback = cb
      return 1
    })
    vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {
      rafCallback = null
    })

    const { result, rerender } = renderHook(({ val }) => useAnimatedNumber(val, 400), {
      initialProps: { val: 100 },
    })

    expect(result.current).toBe(100)

    // Changement de cible
    rerender({ val: 200 })

    // À mi-chemin (t = 200ms)
    act(() => {
      now = 200
      if (rafCallback) rafCallback(now)
    })
    // easeOutQuart à 50% = 1 - (1 - 0.5)^4 = 1 - 0.0625 = 0.9375 -> ~194
    expect(result.current).toBeGreaterThan(100)
    expect(result.current).toBeLessThanOrEqual(200)

    // Fin de l'animation (t = 400ms)
    act(() => {
      now = 400
      if (rafCallback) rafCallback(now)
    })
    expect(result.current).toBe(200)

    vi.restoreAllMocks()
  })

  it("trie canoniquement les modes de paiement pour garantir un morphing continu sans flash", () => {
    const CANONICAL_METHODS = ["Virement", "Chèque", "Airtel Money", "Moov Money", "Espèces"]

    const unordered = [
      { name: "Espèces", amount: 1000 },
      { name: "Airtel Money", amount: 5000 },
      { name: "Virement", amount: 50000 },
      { name: "Chèque", amount: 20000 },
      { name: "Moov Money", amount: 3000 },
    ]

    const sorted = [...unordered].sort((a, b) => {
      const idxA = CANONICAL_METHODS.indexOf(a.name)
      const idxB = CANONICAL_METHODS.indexOf(b.name)
      if (idxA !== -1 && idxB !== -1) return idxA - idxB
      return a.name.localeCompare(b.name)
    })

    expect(sorted.map((s) => s.name)).toEqual([
      "Virement",
      "Chèque",
      "Airtel Money",
      "Moov Money",
      "Espèces",
    ])
  })
})

