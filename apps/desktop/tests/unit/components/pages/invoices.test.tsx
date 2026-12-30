import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import '@testing-library/jest-dom'
import React from 'react'
import { InvoicesPage } from '@/components/pages/invoices'
import { useStore } from '@/lib/store'
import { filterCard, installPointerSupport, openFilters, rowTitles } from '../../../helpers/list-page'

vi.mock('@/lib/store', () => ({ useStore: vi.fn() }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
// L'aperçu répète le numéro et le client de la première facture : il a ses propres tests.
vi.mock('@/components/pages/invoices/InvoicePreview', () => ({ InvoicePreview: () => null }))

const INVOICES = [
  {
    id: 'inv-1',
    number: 'FAC-2026-0001',
    clientId: 'c1',
    clientName: 'Client Comptoir (sans email)',
    clientEmail: null,
    date: '2026-10-27',
    dueDate: '2026-11-26',
    status: 'UNPAID',
    subtotal: 500000,
    total: 643875,
    items: [{ id: 'item-1', description: 'Prestation', quantity: 1, unitPrice: 500000, total: 500000 }],
  },
  {
    id: 'inv-2',
    number: 'FAC-2026-0002',
    clientId: 'c2',
    clientName: 'Total Gabon SA',
    clientEmail: 'comptabilite@total.ga',
    date: '2026-10-25',
    dueDate: '2026-11-25',
    status: 'PAID',
    subtotal: 1000000,
    total: 1287750,
    items: [{ id: 'item-2', description: 'Consulting', quantity: 2, unitPrice: 500000, total: 1000000 }],
    payments: [{ id: 'pay-2', invoiceId: 'inv-2', amount: 1287750, date: '2026-10-26', method: 'Virement Bancaire' }],
  },
]

const renderPage = () => render(<InvoicesPage onCreateInvoice={vi.fn()} onEditInvoice={vi.fn()} />)

describe('Page Factures', () => {
  beforeAll(installPointerSupport)

  beforeEach(() => {
    // Date figée avant l'échéance de FAC-2026-0001 (2026-11-26) : sinon « En retard » dépendrait du jour d'exécution.
    // Seul `Date` est simulé, les minuteries du rendu restent réelles.
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-01T12:00:00'))
    const state = {
      invoices: INVOICES,
      quotes: [],
      creditNotes: [],
      payments: [],
      setInvoices: vi.fn(),
      setQuotes: vi.fn(),
      setPayments: vi.fn(),
      setCreditNotes: vi.fn(),
      settings: { tvaRate: 18, cssRate: 1, tpsRate: 9.5 },
      user: { role: 'admin', id: 'admin-1', name: 'Administrateur' },
      viewFormat: { invoices: 'table' },
      setViewFormat: vi.fn(),
      isDataLoaded: true,
    }
    vi.mocked(useStore).mockImplementation((selector: any) => selector(state))
  })

  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })

  it('affiche les factures, y compris celles sans e-mail client', () => {
    renderPage()
    expect(rowTitles('Factures')).toEqual(['Client Comptoir (sans email)', 'Total Gabon SA'])
    const [, first, second] = within(screen.getByRole('table', { name: 'Factures' })).getAllByRole('row')
    expect(first).toHaveTextContent('FAC-2026-0001')
    expect(second).toHaveTextContent('FAC-2026-0002')
    expect(screen.getByText('2 factures')).toBeInTheDocument()
  })

  it('compte les factures par état, sur les cartes et dans la bulle « Filtrer »', async () => {
    const user = userEvent.setup()
    renderPage()
    const count = (label: string) => filterCard('État des factures', label).count
    expect([count('Toutes'), count('En retard'), count('À venir'), count('Soldées'), count('Brouillons')]).toEqual([2, 0, 1, 1, 0])

    const filters = await openFilters(user)
    expect(filters.labels('Autres états')).toEqual(['À encaisser 1', 'Partielles 0', 'Annulées 0'])
  })

  it('une carte filtre la liste, la choisir à nouveau montre tout', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(filterCard('État des factures', 'Soldées').button)
    expect(filterCard('État des factures', 'Soldées').isActive).toBe(true)
    expect(rowTitles('Factures')).toEqual(['Total Gabon SA'])
    expect(screen.getByText('1 facture')).toBeInTheDocument()

    await user.click(filterCard('État des factures', 'Soldées').button)
    expect(filterCard('État des factures', 'Toutes').isActive).toBe(true)
    expect(rowTitles('Factures')).toHaveLength(2)
  })

  it('le lendemain de l’échéance, la facture passe de « À venir » à « En retard »', () => {
    vi.setSystemTime(new Date('2026-11-27T08:00:00'))
    renderPage()
    expect(filterCard('État des factures', 'En retard').count).toBe(1)
    expect(filterCard('État des factures', 'À venir').count).toBe(0)
    expect(within(screen.getByRole('table', { name: 'Factures' })).getByText(/1 jour de retard/)).toBeInTheDocument()
  })

  it('propose les années des documents et l’année en cours, sans année écrite en dur ni mention Exercice', async () => {
    vi.setSystemTime(new Date('2027-01-05T12:00:00'))
    const user = userEvent.setup()
    renderPage()
    expect(screen.queryByText(/Exercice 202/i)).not.toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Trier la liste' })).toHaveTextContent("Plus récents d'abord")

    const filters = await openFilters(user)
    expect(filters.labels('Année')).toEqual(['Toutes', '2027', '2026'])
    await filters.choose('Année', '2027')
    await filters.close()
    expect(screen.getByText('Aucune facture')).toBeInTheDocument()

    // Le filtre actif reste écrit au-dessus de la liste, et se retire d'un clic.
    await user.click(screen.getByRole('button', { name: /Année 2027/ }))
    expect(rowTitles('Factures')).toHaveLength(2)
  })
})
