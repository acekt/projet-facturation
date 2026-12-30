import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import '@testing-library/jest-dom'
import React from 'react'
import { InvoicesPage } from '@/components/pages/invoices'
import { QuotesPage } from '@/components/pages/quotes'
import { CreditNotesPage } from '@/components/pages/credit-notes'
import { useStore } from '@/lib/store'
import { chooseOption, installPointerSupport, openFilters, rowTitles } from '../../../helpers/list-page'

vi.mock('@/lib/store', () => ({ useStore: vi.fn() }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
// Les aperçus répètent le premier document de la liste : ils ont leurs propres tests.
vi.mock('@/components/pages/invoices/InvoicePreview', () => ({ InvoicePreview: () => null }))
vi.mock('@/components/pages/quotes/QuotePreview', () => ({ QuotePreview: () => null }))
vi.mock('@/components/features/credit-notes/CreditNotePreview', () => ({ CreditNotePreview: () => null }))

const ALPHA = { clientId: 'c1', clientName: 'Alpha Gabon', items: [] }
const BETA = { clientId: 'c2', clientName: 'Beta Services', items: [] }

const STATE = {
  invoices: [
    { ...ALPHA, id: 'inv-2026', number: 'FAC-001/GM/2026', date: '2026-05-10', dueDate: '2026-06-10', status: 'UNPAID', subtotal: 100000, total: 100000 },
    { ...BETA, id: 'inv-2025', number: 'FAC-002/GM/2025', date: '2025-03-15', dueDate: '2025-04-15', status: 'PAID', subtotal: 900000, total: 900000 },
  ],
  quotes: [
    { ...ALPHA, id: 'q-2026', number: 'DEV-001/GM/2026', date: '2026-06-01', validUntil: '2026-07-01', status: 'EN_ATTENTE', subtotal: 150000, total: 150000 },
    { ...BETA, id: 'q-2024', number: 'DEV-002/GM/2024', date: '2024-09-12', validUntil: '2024-10-12', status: 'CONVERTI', subtotal: 750000, total: 750000 },
  ],
  creditNotes: [
    { ...ALPHA, id: 'cn-2026', number: 'AVR-001/GM/2026', invoiceId: 'inv-2026', date: '2026-05-20', total: 50000, status: 'open' },
    { ...BETA, id: 'cn-2023', number: 'AVR-002/GM/2023', invoiceId: 'inv-2025', date: '2023-11-05', total: 400000, status: 'open' },
  ],
  payments: [],
  setInvoices: vi.fn(),
  setQuotes: vi.fn(),
  setPayments: vi.fn(),
  setCreditNotes: vi.fn(),
  setViewFormat: vi.fn(),
  settings: {},
  user: { role: 'admin', id: 'admin-1', name: 'Admin' },
  viewFormat: { invoices: 'table', quotes: 'table', creditNotes: 'table' },
  isDataLoaded: true,
}

describe('Même tri et même filtre par année sur les factures, les devis et les avoirs', () => {
  beforeAll(installPointerSupport)

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-30T12:00:00'))
    vi.mocked(useStore).mockImplementation((selector: any) => selector(STATE))
  })

  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })

  // Les années vont de la plus ancienne des documents (tous types confondus) à l'année en cours, sans trou.
  const YEARS = ['Toutes', '2026', '2025', '2024', '2023']
  it.each([
    { page: 'Factures', element: <InvoicesPage onCreateInvoice={vi.fn()} onEditInvoice={vi.fn()} />, total: '2 factures', year: '2025', single: '1 facture' },
    { page: 'Devis', element: <QuotesPage onCreateQuote={vi.fn()} />, total: '2 devis', year: '2024', single: '1 devis' },
    { page: 'Avoirs', element: <CreditNotesPage />, total: '2 avoirs', year: '2023', single: '1 avoir' },
  ])('$page : les plus récents d’abord, puis par montant, puis une seule année', async ({ page, element, total, year, single }) => {
    const user = userEvent.setup()
    render(element)
    expect(screen.queryByText(/Exercice 202/i)).not.toBeInTheDocument()
    expect(screen.getByText(total)).toBeInTheDocument()
    expect(rowTitles(page)).toEqual(['Alpha Gabon', 'Beta Services'])

    await chooseOption(user, 'Trier la liste', 'Montant décroissant')
    expect(rowTitles(page)).toEqual(['Beta Services', 'Alpha Gabon'])

    const filters = await openFilters(user)
    expect(filters.labels('Année')).toEqual(YEARS)
    await filters.choose('Année', year)
    await filters.close()
    expect(screen.getByText(single)).toBeInTheDocument()
    expect(rowTitles(page)).toEqual(['Beta Services'])
  })
})
