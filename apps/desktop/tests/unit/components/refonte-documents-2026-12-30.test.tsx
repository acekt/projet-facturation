// @vitest-environment jsdom
/** Refonte visuelle (ADR-0109) : encaisser, annuler, vérifier avant d'émettre, remplir les lignes d'un document. */
import '@testing-library/jest-dom/vitest'
import * as React from 'react'
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from 'sonner'
import { EditorItemsTable } from '@/components/editor/EditorItemsTable'
import { EditorSteps } from '@/components/editor/EditorSteps'
import { InvoiceReviewDialog } from '@/components/editor/InvoiceReviewDialog'
import { InvoiceCancelDialog } from '@/components/pages/invoices/InvoiceCancelDialog'
import { PaymentDialog, quickPayments, type PaymentFormValues } from '@/components/pages/invoices/PaymentDialog'
import { useStore, type Client, type DraftItem, type Invoice, type Quote, type Service } from '@/lib/store'
import { installPointerSupport } from '../../helpers/list-page'

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { info: vi.fn(), warning: vi.fn(), success: vi.fn(), error: vi.fn(), loading: vi.fn() }) }))
vi.mock('@/app/actions/service.actions', () => ({ createService: vi.fn() }))
vi.mock('@/app/actions/custom-options.actions', () => ({ getCustomSelectOptionsAction: vi.fn(async () => ({ success: true, data: { added: [], hiddenValues: [] } })), addCustomSelectOptionAction: vi.fn(), removeCustomSelectOptionAction: vi.fn() }))

beforeAll(installPointerSupport)
beforeEach(() => vi.clearAllMocks())
afterEach(cleanup)

const plain = (text: string | null | undefined) => (text ?? '').replace(/[\u202f\u00a0]/g, ' ')
const invoice = (over: Partial<Invoice> = {}) =>
  ({ id: 'f1', number: 'FAC-010/ADS/2026', clientId: 'c1', clientName: 'Alpha', date: '2026-12-01', dueDate: '2027-01-15', status: 'UNPAID', subtotal: 100_000, total: 100_000, items: [], payments: [], ...over }) as unknown as Invoice

describe('Enregistrer un règlement', () => {
  const amount = () => screen.getByRole('textbox', { name: /Montant reçu/ })
  const save = () => screen.getByRole('button', { name: /Enregistrer le règlement|Enregistrement/ })
  const open = (over: Partial<Invoice> = {}, onSubmit = vi.fn(async (_values: PaymentFormValues) => true)) => {
    const onOpenChange = vi.fn()
    render(<PaymentDialog isOpen invoice={invoice(over)} onOpenChange={onOpenChange} onSubmit={onSubmit} />)
    return { onSubmit, onOpenChange }
  }

  it('propose le reste à payer, un acompte en un clic, et dit ce qu’il restera', async () => {
    const { onSubmit, onOpenChange } = open({ payments: [{ id: 'p1', amount: 20_000, date: '2026-12-05', paymentMethod: 'Espèces' }] as never })
    // Le champ a le curseur dès l'ouverture : la valeur y est brute, prête à être retapée.
    await waitFor(() => expect(amount()).toHaveFocus())
    expect(amount()).toHaveValue('80000')
    expect(amount()).toHaveAccessibleDescription('La facture sera soldée.')
    await userEvent.click(within(screen.getByRole('group', { name: 'Montants courants' })).getByRole('button', { name: /^50/ }))
    expect(plain(document.getElementById('payment-amount-hint')!.textContent)).toBe('Il restera 30 000 FCFA à payer.')
    await userEvent.click(save())
    expect(onSubmit).toHaveBeenCalledOnce()
    expect(onSubmit.mock.calls[0][0]).toMatchObject({ amount: 50_000, paymentMethod: 'Espèces', reference: expect.stringMatching(/^REG-\d{8}-\d{4}$/) })
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
  })

  it('un montant trop élevé se signale pendant la saisie, un champ vide seulement à l’enregistrement', async () => {
    const { onSubmit } = open()
    await userEvent.clear(amount())
    expect(screen.queryByRole('alert')).toBeNull()
    await userEvent.type(amount(), '100001')
    expect(plain(screen.getByRole('alert').textContent)).toBe('Le montant dépasse le reste à payer (100 000 FCFA).')
    await userEvent.clear(amount())
    await userEvent.click(save())
    expect(screen.getByRole('alert')).toHaveTextContent('Saisissez le montant reçu.')
    await waitFor(() => expect(amount()).toHaveFocus())
    expect(onSubmit).not.toHaveBeenCalled()
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('refusé par le serveur, la saisie reste à l’écran ; un double clic n’encaisse qu’une fois', async () => {
    let answer: (value: boolean) => void = () => undefined
    const { onSubmit, onOpenChange } = open({}, vi.fn(() => new Promise<boolean>((resolve) => { answer = resolve })))
    await userEvent.dblClick(save())
    expect(onSubmit).toHaveBeenCalledOnce()
    await act(async () => answer(false))
    expect(onOpenChange).not.toHaveBeenCalled()
    expect(save()).toBeEnabled()
  })

  it('les acomptes proposés ne dépassent jamais ce qui reste', () => {
    expect(quickPayments(100_000, 100_000).map((choice) => choice.value)).toEqual([100_000, 50_000, 30_000])
    expect(quickPayments(100_000, 40_000).map((choice) => choice.value)).toEqual([40_000, 30_000])
    expect(quickPayments(100_000, 30_000).map((choice) => choice.value)).toEqual([30_000])
  })
})

describe('Annuler une facture', () => {
  it('annonce ce que devient le devis d’origine', async () => {
    act(() => useStore.setState({ quotes: [{ id: 'q1', number: 'DEV-004/ADS/2026' }] as unknown as Quote[] }))
    function Host() {
      const [remove, setRemove] = React.useState(false)
      return <InvoiceCancelDialog invoice={invoice({ quoteId: 'q1' })} onOpenChange={() => undefined} deleteAssociatedQuote={remove} onDeleteAssociatedQuoteChange={setRemove} onConfirm={async () => true} />
    }
    render(<Host />)
    expect(screen.getByRole('alertdialog', { name: /^Annuler la facture FAC-010\/ADS\/2026\s\?$/ })).toBeInTheDocument()
    expect(screen.getByText(/Le devis DEV-004\/ADS\/2026 redeviendra « En attente »/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('switch', { name: "Supprimer aussi le devis d'origine" }))
    expect(screen.getByText('Le devis DEV-004/ADS/2026 sera supprimé.')).toBeInTheDocument()
  })
})

const services = [
  { id: 's1', name: 'Extincteur', category: 'Sécurité', unitPrice: 25_000, trackStock: 1, stockQuantity: 3, minStockAlert: 1 },
  { id: 's2', name: 'Audit', category: 'Conseil', unitPrice: 90_000, trackStock: 0 },
] as unknown as Service[]
const line = (id: string, over: Partial<DraftItem> = {}): DraftItem => ({ id, description: '', quantity: 1, unitPrice: 0, total: 0, ...over })

describe('Vérifier avant d’émettre', () => {
  it('rappelle le client, le total, les dates et ce qui sort du stock', async () => {
    const onIssue = vi.fn(async () => true)
    render(<InvoiceReviewDialog open onOpenChange={() => undefined} client={{ id: 'c1', name: 'Alpha' } as Client} total={148_500} issueDate="2026-12-30" dueDate="2027-01-29" number="FAC-011/ADS/2026" numberingError={null} items={[line('1', { serviceId: 's1', description: 'Extincteur', quantity: 2, unitPrice: 25_000, total: 50_000 })]} services={services} onIssue={onIssue} />)
    const dialog = screen.getByRole('alertdialog')
    const text = plain(dialog.textContent)
    for (const part of ['Alpha', '148 500 FCFA', 'FAC-011/ADS/2026', '30/12/2026', '29/01/2027', "Sortie de stock à l'émission : 2 × Extincteur."]) expect(text).toContain(part)
    await userEvent.click(screen.getByRole('button', { name: 'Émettre la facture' }))
    expect(onIssue).toHaveBeenCalledOnce()
  })
  it('les étapes disent où l’on en est et y mènent d’un clic', async () => {
    const onSelect = vi.fn()
    render(<EditorSteps current="articles" finalLabel="Vérifier" onSelect={onSelect} />)
    const steps = within(screen.getByRole('list', { name: 'Étapes' })).getAllByRole('button')
    expect(steps.map((step) => step.getAttribute('aria-current'))).toEqual([null, 'step', null])
    expect(steps[0]).toHaveTextContent(/terminé/)
    await userEvent.click(steps[2])
    expect(onSelect).toHaveBeenCalledExactlyOnceWith('final')
  })
})

describe('Lignes d’un document', () => {
  /** L'éditeur, réduit à ses lignes : ce que voit l'utilisateur après chaque geste. */
  function Editor({ initial, onItems, documentType }: { initial: DraftItem[]; onItems: (items: DraftItem[]) => void; documentType?: 'facture' | 'devis' }) {
    const [items, setItems] = React.useState(initial)
    React.useEffect(() => onItems(items), [items, onItems])
    return (
      <EditorItemsTable
        items={items}
        services={services}
        documentType={documentType}
        onUpdateItem={(id, field, value) => setItems((all) => all.map((item) => (item.id === id ? { ...item, [field]: value } : item)))}
        onAddItem={(service) => setItems((all) => [...all, line(`n${all.length}`, service ? { serviceId: service.id, description: service.name, unitPrice: service.unitPrice } : {})])}
        onRemoveItem={(id) => setItems((all) => all.filter((item) => item.id !== id))}
      />
    )
  }
  const mount = (initial: DraftItem[], documentType?: 'facture' | 'devis') => {
    let items: DraftItem[] = initial
    const track = (next: DraftItem[]) => { items = next }
    render(<Editor initial={initial} onItems={track} documentType={documentType} />)
    return { rows: () => items.map((item) => [item.description, item.quantity]) }
  }
  const pick = async (trigger: HTMLElement, name: string) => {
    await userEvent.click(trigger)
    await userEvent.type(await screen.findByPlaceholderText(/Rechercher une prestation/), `${name}{Enter}`)
  }
  const add = () => screen.getByRole('button', { name: 'Ajouter un article' })

  it('choisir un article remplit la ligne et amène sur sa quantité', async () => {
    const { rows } = mount([line('1')])
    expect(screen.queryByRole('button', { name: 'Ajouter un article' })).toBeNull()
    await pick(screen.getByRole('combobox', { name: 'Sélectionner une prestation' }), 'Audit')
    expect(rows()).toEqual([['Audit', 1]])
    await waitFor(() => expect(screen.getByRole('textbox', { name: 'Quantité, ligne 1' })).toHaveFocus())
  })
  it('le même article ne s’écrit pas deux fois : sa quantité augmente', async () => {
    const { rows } = mount([line('1', { serviceId: 's2', description: 'Audit', unitPrice: 90_000 })])
    await pick(add(), 'Audit')
    expect(rows()).toEqual([['Audit', 2]])
    expect(toast.info).toHaveBeenCalledWith(expect.stringContaining('ligne 1'))
    await pick(add(), 'Extincteur')
    expect(rows()).toEqual([['Audit', 2], ['Extincteur', 1]])
  })
  it('une ligne déjà remplie n’est jamais effacée par un article présent ailleurs', async () => {
    const { rows } = mount([line('1', { serviceId: 's2', description: 'Audit' }), line('2', { serviceId: 's1', description: 'Extincteur' })])
    await pick(screen.getAllByRole('combobox', { name: 'Sélectionner une prestation' })[1], 'Audit')
    expect(rows()).toEqual([['Audit', 1], ['Extincteur', 1]])
    expect(toast.warning).toHaveBeenCalledOnce()
  })
  it('un stock insuffisant bloque la facture, il prévient seulement sur un devis', () => {
    const short = [line('1', { serviceId: 's1', description: 'Extincteur', quantity: 5 })]
    mount(short)
    expect(screen.getByText(/Stock insuffisant : 5 demandés/)).toHaveTextContent('Émission impossible ; le brouillon reste possible.')
    cleanup()
    mount(short, 'devis')
    expect(screen.getByText(/Stock insuffisant/)).toHaveTextContent('Réapprovisionnement nécessaire avant facturation.')
  })
})
