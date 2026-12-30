// @vitest-environment jsdom
/** Refonte visuelle (ADR-0109) : ce que gardent les listes, les fiches et la fenêtre quand on change d'écran. */
import '@testing-library/jest-dom/vitest'
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useListPage } from '@/lib/hooks/useListPage'
import { useShowMore } from '@/lib/hooks/useShowMore'
import { useWindowControls } from '@/lib/hooks/useWindowControls'

afterEach(cleanup)

describe('Boutons de la fenêtre Windows', () => {
  const setWindowControls = vi.fn(async () => undefined)
  beforeEach(() => {
    setWindowControls.mockClear()
    vi.stubGlobal('electron', { setWindowControls })
  })
  afterEach(() => vi.unstubAllGlobals())
  const last = () => setWindowControls.mock.calls.at(-1) as unknown[] | undefined

  it('l’écran du dessus décide, puis rend la main en se fermant', () => {
    const page = renderHook(({ tone }: { tone: 'light' | 'dark' }) => useWindowControls(tone), { initialProps: { tone: 'dark' } })
    const viewer = renderHook(() => useWindowControls('light'))
    expect(last()).toEqual(['light'])
    // La page change de thème derrière l'aperçu : les boutons restent accordés à l'aperçu.
    page.rerender({ tone: 'light' })
    page.rerender({ tone: 'dark' })
    expect(last()).toEqual(['light'])
    viewer.unmount()
    expect(last()).toEqual(['dark'])
  })
  it('fermer un écran resté dessous ne change rien', () => {
    const below = renderHook(() => useWindowControls('dark'))
    renderHook(() => useWindowControls('light'))
    below.unmount()
    expect(last()).toEqual(['light'])
  })
})

describe('Page affichée d’une liste', () => {
  const rows = (count: number) => Array.from({ length: count }, (_, i) => ({ id: `n${i + 1}` }))
  const mount = (count: number) =>
    renderHook(({ items, resetKey }: { items: { id: string }[]; resetKey: string }) => useListPage(items, 'horizontal', resetKey), { initialProps: { items: rows(count), resetKey: '' } })

  it('changer de filtre ou de tri revient à la première page', () => {
    const list = mount(30)
    act(() => list.result.current.pagination.onPageChange(3))
    expect(list.result.current.visible[0].id).toBe('n19')
    list.rerender({ items: rows(30), resetKey: 'overdue' })
    expect(list.result.current.pagination.currentPage).toBe(1)
  })
  it('après une suppression, la dernière page disparue cède la place à la précédente', () => {
    const list = mount(19)
    act(() => list.result.current.pagination.onPageChange(3))
    list.rerender({ items: rows(18), resetKey: '' })
    expect(list.result.current.pagination).toMatchObject({ currentPage: 2, totalPages: 2, totalItems: 18 })
    expect(list.result.current.visible).toHaveLength(9)
  })
  it('l’aperçu montre la ligne choisie, sinon la première', () => {
    const list = mount(12)
    expect(list.result.current.chosen?.id).toBe('n1')
    act(() => list.result.current.choose('n5'))
    expect(list.result.current.chosen?.id).toBe('n5')
    act(() => list.result.current.pagination.onPageChange(2))
    expect(list.result.current.chosen?.id).toBe('n10')
    expect(mount(0).result.current.chosen).toBeUndefined()
  })
  it('un élément qui vient d’être créé est montré sur sa page', () => {
    const list = mount(20)
    act(() => list.result.current.reveal('n20'))
    expect(list.result.current.pagination.currentPage).toBe(3)
    expect(list.result.current.chosen?.id).toBe('n20')
  })
})

describe('Fiche longue', () => {
  it('montre le début, puis la suite à la demande, et recommence sur une autre fiche', () => {
    const items = Array.from({ length: 12 }, (_, i) => i)
    const view = renderHook(({ resetKey }) => useShowMore(items, 5, resetKey), { initialProps: { resetKey: 'c1' } })
    expect([view.result.current.visible.length, view.result.current.remaining]).toEqual([5, 7])
    act(() => view.result.current.showMore())
    act(() => view.result.current.showMore())
    expect([view.result.current.visible.length, view.result.current.remaining]).toEqual([12, 0])
    view.rerender({ resetKey: 'c2' })
    expect(view.result.current.visible).toHaveLength(5)
  })
})
