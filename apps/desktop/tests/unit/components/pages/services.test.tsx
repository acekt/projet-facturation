import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import '@testing-library/jest-dom'
import React from 'react'
import { ServicesPage } from '@/components/pages/services'
import { useStore } from '@/lib/store'
import { chooseOption, filterCard, installPointerSupport, openFilters, openRowMenu, rowTitles } from '../../../helpers/list-page'

const deleteService = vi.hoisted(() => vi.fn())

vi.mock('@/lib/store', () => ({ useStore: vi.fn() }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('@/app/actions/service.actions', () => ({ createService: vi.fn(), updateService: vi.fn(), deleteService }))
// L'aperçu répète le premier service de la liste : il a ses propres tests.
vi.mock('@/components/pages/services/ServicePreview', () => ({ ServicePreview: () => null }))

const mockStore = (state: Record<string, unknown>) =>
  vi.mocked(useStore).mockImplementation((selector: any) =>
    selector({
      invoices: [],
      creditNotes: [],
      user: { role: 'admin' },
      viewFormat: { services: 'table' },
      setViewFormat: vi.fn(),
      isDataLoaded: true,
      addService: vi.fn(),
      removeService: vi.fn(),
      updateService: vi.fn(),
      ...state,
    })
  )

const ONE_SERVICE = [{ id: '1', name: 'Service 1', description: 'Desc 1', unitPrice: 100, category: 'Cat 1' }]

describe('Page Services', () => {
  beforeAll(installPointerSupport)
  beforeEach(() => {
    vi.clearAllMocks()
    deleteService.mockImplementation(() => new Promise((resolve) => setTimeout(() => resolve({ success: true }), 100)))
  })
  afterEach(cleanup)

  it('ne supprime qu’une fois, même avec trois clics', async () => {
    const user = userEvent.setup()
    const removeService = vi.fn()
    mockStore({ services: ONE_SERVICE, removeService })
    render(<ServicesPage />)

    const menu = await openRowMenu(user, 'Actions du service Service 1')
    await menu.choose('Supprimer')
    const confirm = within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Supprimer' })
    fireEvent.click(confirm)
    fireEvent.click(confirm)
    fireEvent.click(confirm)

    await waitFor(() => expect(removeService).toHaveBeenCalledTimes(1))
    expect(deleteService).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
  })

  it('un opérateur consulte le catalogue sans pouvoir le modifier', async () => {
    const user = userEvent.setup()
    mockStore({ services: ONE_SERVICE, user: { role: 'user' } })
    render(<ServicesPage />)

    expect(screen.queryByRole('button', { name: 'Nouveau service' })).not.toBeInTheDocument()
    expect(screen.getByText('Consultation seule')).toBeInTheDocument()
    const menu = await openRowMenu(user, 'Actions du service Service 1')
    expect(menu.actions).toEqual(['Voir les détails'])
  })

  it('n’affiche qu’une page quand le catalogue compte 2 000 services', () => {
    const services = Array.from({ length: 2000 }, (_, i) => ({ id: `s-${i}`, name: `Service ${i}`, description: '', unitPrice: 100, category: 'Cat 1' }))
    mockStore({ services })
    const start = performance.now()
    render(<ServicesPage />)
    expect(performance.now() - start).toBeLessThan(2500)
    expect(screen.getByText('2 000 services', { normalizer: (text) => text.replace(/\s/g, ' ') })).toBeInTheDocument()
    expect(rowTitles('Services').length).toBeLessThanOrEqual(30)
  })

  it('filtre par nature et par catégorie, puis trie par prix', async () => {
    const user = userEvent.setup()
    mockStore({
      services: [
        { id: '1', name: 'Extincteur CO2', description: 'Matériel', unitPrice: 50000, category: 'Sécurité & Incendie', trackStock: 1, stockQuantity: 20 },
        { id: '2', name: 'Audit sécurité', description: 'Prestation', unitPrice: 150000, category: 'Audit & Conseil', trackStock: 0 },
        { id: '3', name: 'Détecteur fumée', description: 'Prestation pose', unitPrice: 25000, category: 'Sécurité & Incendie', trackStock: 0 },
      ],
    })
    render(<ServicesPage />)
    expect(rowTitles('Services')).toEqual(['Audit sécurité', 'Détecteur fumée', 'Extincteur CO2'])

    const filters = await openFilters(user)
    expect(filters.labels('Catégorie')).toEqual(['Audit & Conseil 1', 'Sécurité & Incendie 2'])
    await filters.choose('Catégorie', 'Sécurité & Incendie')
    await filters.close()
    expect(rowTitles('Services')).toEqual(['Détecteur fumée', 'Extincteur CO2'])

    // Les cartes comptent ce qu'elles afficheraient avec la catégorie choisie.
    expect(filterCard('Nature des services', 'Articles').count).toBe(1)
    await user.click(filterCard('Nature des services', 'Articles').button)
    expect(rowTitles('Services')).toEqual(['Extincteur CO2'])

    await user.click(screen.getByRole('button', { name: 'Réinitialiser les filtres' }))
    await chooseOption(user, 'Trier les services', 'Prix croissant')
    expect(rowTitles('Services')).toEqual(['Détecteur fumée', 'Extincteur CO2', 'Audit sécurité'])
  })
})
