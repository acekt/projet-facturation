import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import '@testing-library/jest-dom'
import React from 'react'
import { ClientsPage } from '@/components/pages/clients'
import { useStore } from '@/lib/store'
import { chooseOption, filterCard, installPointerSupport, openRowMenu, rowTitles } from '../../../helpers/list-page'

const deleteClient = vi.hoisted(() => vi.fn())

vi.mock('@/lib/store', () => ({ useStore: vi.fn() }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('@/app/actions/client.actions', () => ({ createClient: vi.fn(), updateClient: vi.fn(), deleteClient }))
// L'aperçu répète le premier client de la liste : il a ses propres tests.
vi.mock('@/components/pages/clients/ClientPreview', () => ({ ClientPreview: () => null }))

const mockStore = (state: Record<string, unknown>) =>
  vi.mocked(useStore).mockImplementation((selector: any) =>
    selector({
      invoices: [],
      quotes: [],
      creditNotes: [],
      user: { role: 'admin' },
      viewFormat: { clients: 'table' },
      setViewFormat: vi.fn(),
      isDataLoaded: true,
      addClient: vi.fn(),
      removeClient: vi.fn(),
      updateClient: vi.fn(),
      ...state,
    })
  )

const client = (id: string, name: string) => ({ id, name, email: `${id}@example.invalid`, phone: '+241 01 02 03 04', address: '', createdAt: '2026-01-05T08:00:00.000Z' })
const ONE_CLIENT = [client('1', 'Client 1')]

describe('Page Clients', () => {
  beforeAll(installPointerSupport)
  beforeEach(() => {
    vi.clearAllMocks()
    deleteClient.mockImplementation(() => new Promise((resolve) => setTimeout(() => resolve({ success: true }), 100)))
  })
  afterEach(cleanup)

  it('ne supprime qu’une fois, même avec trois clics', async () => {
    const user = userEvent.setup()
    const removeClient = vi.fn()
    mockStore({ clients: ONE_CLIENT, removeClient })
    render(<ClientsPage />)

    const menu = await openRowMenu(user, 'Actions du client Client 1')
    await menu.choose('Supprimer')
    const confirm = within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Supprimer' })
    fireEvent.click(confirm)
    fireEvent.click(confirm)
    fireEvent.click(confirm)

    await waitFor(() => expect(removeClient).toHaveBeenCalledTimes(1))
    expect(deleteClient).toHaveBeenCalledTimes(1)
  })

  it('un opérateur crée et modifie des clients, mais n’en supprime pas', async () => {
    const user = userEvent.setup()
    mockStore({ clients: ONE_CLIENT, user: { role: 'user' } })
    render(<ClientsPage />)

    expect(screen.getByRole('button', { name: 'Nouveau client' })).toBeInTheDocument()
    const menu = await openRowMenu(user, 'Actions du client Client 1')
    expect(menu.actions).toEqual(['Ouvrir la fiche', 'Facturer ce client', 'Établir un devis', 'Modifier', 'Désactiver'])
  })

  it('compte ce que chaque client doit et trie par reste à payer', async () => {
    const user = userEvent.setup()
    const invoice = (id: string, clientId: string, total: number, dueDate: string) => ({
      id, number: `FAC-${id}/GM/2026`, clientId, clientName: '', date: '2026-01-10', dueDate, status: 'UNPAID', subtotal: total, total, items: [],
    })
    mockStore({
      clients: [client('a', 'Alpha Gabon'), client('b', 'Beta Services'), client('c', 'Cabinet Ogooué')],
      invoices: [invoice('001', 'b', 40000, '2026-02-10'), invoice('002', 'c', 90000, '2999-12-31')],
    })
    render(<ClientsPage />)

    const count = (label: string) => filterCard('État des clients', label).count
    expect([count('Tous'), count('À recevoir'), count('En retard'), count('Actifs'), count('Inactifs')]).toEqual([3, 2, 1, 3, 0])
    expect(rowTitles('Clients')).toEqual(['Alpha Gabon', 'Beta Services', 'Cabinet Ogooué'])

    await chooseOption(user, 'Trier les clients', 'Reste à payer')
    expect(rowTitles('Clients')).toEqual(['Cabinet Ogooué', 'Beta Services', 'Alpha Gabon'])
    await user.click(filterCard('État des clients', 'En retard').button)
    expect(rowTitles('Clients')).toEqual(['Beta Services'])
  })

  it('n’affiche qu’une page quand le carnet compte 2 000 clients', () => {
    const book = (count: number) => Array.from({ length: count }, (_, i) => client(`c-${i}`, `Client ${i}`))
    // Un premier affichage à blanc : sans lui, la mesure compterait aussi le chargement des composants.
    mockStore({ clients: book(3) })
    render(<ClientsPage />).unmount()
    vi.mocked(useStore).mockClear()

    mockStore({ clients: book(2000) })
    const start = performance.now()
    render(<ClientsPage />)
    expect(performance.now() - start).toBeLessThan(2500)
    expect(rowTitles('Clients').length).toBeLessThanOrEqual(30)
    // Pas de rendus en chaîne : la page lit le carnet une fois, deux au plus si la hauteur de la liste change le nombre
    // de lignes. Les menus et les listes de choix se mesurent ensuite seuls, sans redessiner la page.
    const pageRenders = vi.mocked(useStore).mock.results.filter((read) => read.value && typeof read.value === 'object' && 'clients' in read.value)
    expect(pageRenders.length).toBeGreaterThan(0)
    expect(pageRenders.length).toBeLessThanOrEqual(2)
  })
})
