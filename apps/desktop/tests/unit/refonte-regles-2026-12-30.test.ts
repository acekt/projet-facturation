/** Refonte visuelle (ADR-0109) : règles sur lesquelles s'appuient les listes, les fiches, les éditeurs et le livre des comptes. */
import { describe, expect, it } from 'vitest'
import type { Client, CreditNote, DraftItem, Invoice, Quote, Service } from '@/lib/store'
import { buildClientBalances, EMPTY_CLIENT_BALANCE } from '@/lib/utils/client-balance'
import { averageDelay, buildClientFile, clientHeadline, clientNextStep, clientSince, clientsHeadline, clientState, clientTimeline, paymentHabit, settlementDelays } from '@/lib/utils/client-file'
import { getCreditNoteNatureInfo, getEffectiveCreditNoteCategory, type InvoiceStatusInfo } from '@/lib/utils/credit-note-status'
import { appliedTaxNames, currentDraftStep, documentDraftErrors, stockLeaving, stockShortages } from '@/lib/utils/document-draft'
import { documentTitle, isProvisionalInvoiceNumber } from '@/lib/utils/document-number'
import { invoiceState, matchesInvoiceStatus, quoteState } from '@/lib/utils/document-status'
import { getInvoicePaymentSummary } from '@/lib/utils/invoice-payment'
import { buildLedgerAccounts, expensesByCategory, filterLedgerEntries, ledgerAccountOf, ledgerEntryTitle, ledgerPeriodBounds, shiftPeriod } from '@/lib/utils/ledger'
import { buildServiceUsage } from '@/lib/utils/service-usage'
import { stockUnitSuffix } from '@/lib/utils/stock-item'

const TODAY = '2026-12-30'
const plain = (text: string) => text.replace(/[\u202f\u00a0]/g, ' ')

let serial = 0
const invoice = (over: Partial<Invoice> = {}): Invoice => {
  serial += 1
  return { id: `inv-${serial}`, number: `FAC-${String(serial).padStart(3, '0')}/ADS/2026`, clientId: 'c1', clientName: 'Alpha', date: '2026-11-01', dueDate: '2026-12-01', status: 'UNPAID', subtotal: 1000, total: 1000, items: [], ...over } as unknown as Invoice
}
const quote = (over: Partial<Quote> = {}): Quote => ({ id: 'q1', number: 'DEV-001/ADS/2026', clientId: 'c1', clientName: 'Alpha', date: '2026-12-10', validUntil: '2027-01-04', status: 'EN_ATTENTE', total: 5000, items: [], ...over }) as unknown as Quote
const pay = (amount: number, date: string, paymentMethod = 'Espèces') => ({ id: `p-${date}-${amount}`, amount, date, paymentMethod }) as never
const client = (over: Partial<Client> = {}): Client => ({ id: 'c1', name: 'Alpha', createdAt: '2024-03-02T08:00:00.000Z', ...over }) as Client

describe('État d’une facture ou d’un devis tel qu’il se lit dans une liste', () => {
  const state = (over: Partial<Invoice>) => {
    const doc = invoice(over)
    return invoiceState(doc, getInvoicePaymentSummary(doc, [], TODAY), TODAY)
  }
  it('dit quand, pas seulement quoi', () => {
    expect(state({ dueDate: '2027-01-21' })).toEqual({ key: 'upcoming', label: 'Dans 22 jours' })
    expect(state({ dueDate: '2026-12-31' }).label).toBe('Demain')
    expect(state({ dueDate: TODAY }).label).toBe("Échéance aujourd'hui")
    expect(state({ dueDate: '2026-12-29' })).toEqual({ key: 'overdue', label: '1 jour de retard' })
    expect(state({ dueDate: '2026-11-14' }).label).toBe('46 jours de retard')
    expect(state({ dueDate: '2027-01-21', payments: [pay(400, '2026-12-01')] })).toEqual({ key: 'partial', label: 'Partielle' })
    expect(state({ status: 'PAID', payments: [pay(600, '2026-11-20'), pay(400, '2026-12-18')] })).toEqual({ key: 'paid', label: 'Soldée le 18 déc.' })
    expect(state({ status: 'draft' as never }).key).toBe('draft')
  })
  it('« À venir » réunit ce qui reste à payer sans retard, acompte compris', () => {
    const of = (over: Partial<Invoice>) => matchesInvoiceStatus(getInvoicePaymentSummary(invoice(over), [], TODAY), 'upcoming')
    expect([of({ dueDate: '2027-01-21' }), of({ dueDate: '2027-01-21', payments: [pay(400, '2026-12-01')] }), of({ dueDate: '2026-12-01' }), of({ status: 'PAID', payments: [pay(1000, '2026-12-01')] })]).toEqual([true, true, false, false])
  })
  it('un devis en cours annonce le temps qu’il reste au client', () => {
    expect(quoteState(quote(), TODAY)).toEqual({ key: 'waiting', label: 'En attente', validity: 'Valable encore 5 jours' })
    expect(quoteState(quote({ validUntil: '2026-12-31' }), TODAY).validity).toBe('Expire demain')
    expect(quoteState(quote({ status: 'ENVOYE' as never }), TODAY).key).toBe('sent')
    expect(quoteState(quote({ validUntil: '' }), TODAY).validity).toBeUndefined()
  })
  it('un brouillon n’affiche jamais sa référence interne', () => {
    expect(isProvisionalInvoiceNumber('BRO-13CB')).toBe(true)
    expect(documentTitle('Facture', 'BRO-13CB')).toBe('Brouillon de facture')
    expect(documentTitle('Facture', 'FAC-147/GM/2026-E8EA')).toBe('Facture FAC-147/GM/2026')
  })
})

describe('Avoirs : nature et filtre viennent de la même règle', () => {
  const note = (over: Partial<CreditNote>) => ({ id: 'cn', invoiceId: 'i1', total: 300, status: 'open', reason: '', ...over }) as unknown as CreditNote
  const paidInvoice: InvoiceStatusInfo = { status: 'PAID', total: 1000, paidAmount: 1000, remainingAmount: 0, creditedAmount: 300 }
  it.each([
    ['trop-perçu', note({}), paidInvoice, 'to_refund', 'open'],
    ['trop-perçu gardé', note({ reason: '[Crédit client] Retour' }), paidInvoice, 'kept', 'credit'],
    ['facture non payée', note({}), { ...paidInvoice, paidAmount: 0 }, 'deducted', 'applied'],
    ['facture introuvable', note({}), null, 'unlinked', 'applied'],
    ['remboursé', note({ status: 'applied', reason: '[Remboursement effectif] Retour' }), paidInvoice, 'refunded', 'applied'],
    ['annulé', note({ status: 'cancelled' }), paidInvoice, 'cancelled', 'cancelled'],
  ] as const)('%s', (_label, creditNote, info, nature, category) => {
    expect(getCreditNoteNatureInfo(creditNote, info).key).toBe(nature)
    expect(getEffectiveCreditNoteCategory(creditNote, info)).toBe(category)
  })
})

describe('Fiche d’un client', () => {
  const settled = (issued: string, due: string, paidOn: string) => invoice({ status: 'PAID', date: issued, dueDate: due, payments: [pay(1000, paidOn)] })
  const fileOf = (invoices: Invoice[], quotes: Quote[] = [], creditNotes: CreditNote[] = []) => {
    const who = client()
    return { who, file: buildClientFile(who, { invoices, quotes, creditNotes }, TODAY), balance: buildClientBalances(invoices, creditNotes).get('c1') ?? EMPTY_CLIENT_BALANCE }
  }

  it('ce que le client doit passe avant tout, sauf s’il ne peut plus être facturé', () => {
    const of = (over: Partial<typeof EMPTY_CLIENT_BALANCE>, status?: string) => clientState({ status } as Client, { ...EMPTY_CLIENT_BALANCE, ...over }).label
    expect([of({ overdue: 5, remaining: 9 }), of({ remaining: 9 }), of({ invoiceCount: 2 }), of({}), of({ overdue: 5 }, 'inactif')]).toEqual(['En retard', 'À recevoir', 'À jour', 'Aucune facture', 'Inactif'])
  })
  it('ne range que ses propres documents, du plus récent au plus ancien', () => {
    const { file } = fileOf([invoice({ date: '2026-01-05' }), invoice({ date: '2026-06-05' }), invoice({ clientId: 'autre' }), invoice({ deletedAt: '2026-06-06' })])
    expect(file.invoices.map((entry) => entry.invoice.date)).toEqual(['2026-06-05', '2026-01-05'])
  })
  it('calcule un délai moyen de paiement et reconnaît un bon payeur', () => {
    const { who, file, balance } = fileOf([settled('2026-01-01', '2026-01-31', '2026-01-11'), settled('2026-03-01', '2026-03-31', '2026-03-21')])
    expect(settlementDelays(file).map((delay) => delay.days)).toEqual([10, 20])
    expect(averageDelay(settlementDelays(file))).toEqual({ days: 15, allowed: 30 })
    expect(averageDelay([])).toBeNull()
    expect(paymentHabit(file)).toEqual({ missed: 0, total: 2 })
    expect(clientHeadline(who, file, balance, TODAY)).toBe("Bon payeur : toujours réglé avant l'échéance.")
  })
  it('ne juge pas un client sur une seule facture, ni sur un acompte versé avant la facture', () => {
    const { file } = fileOf([settled('2026-03-01', '2026-03-31', '2026-02-20')])
    expect(settlementDelays(file)[0].days).toBe(0)
    expect(paymentHabit(file)).toBeNull()
  })
  it('la prochaine étape est le retard, puis le trop-perçu, puis le devis sans réponse', () => {
    const late = invoice({ dueDate: '2026-12-20' })
    const overdue = fileOf([late], [quote()])
    expect(clientHeadline(overdue.who, overdue.file, overdue.balance, TODAY)).toBe('Une facture en retard de 10 jours.')
    expect(clientNextStep(overdue.file, overdue.balance, TODAY)).toMatchObject({ kind: 'overdue', invoice: { id: late.id }, count: 1 })

    const none = fileOf([], [quote()])
    expect(clientNextStep(none.file, { ...none.balance, credit: 300 }, TODAY)?.kind).toBe('credit')
    const step = clientNextStep(none.file, none.balance, TODAY)
    expect(step).toMatchObject({ kind: 'quote', title: 'DEV-001/ADS/2026 attend une réponse' })
    expect(plain(step!.text)).toBe('5 000 FCFA, valable encore 5 jours.')
    expect(clientNextStep(fileOf([]).file, EMPTY_CLIENT_BALANCE, TODAY)).toBeNull()
  })
  it('raconte l’histoire dans l’ordre : le même jour, le paiement avant la facture, la facture avant son devis', () => {
    const { who, file } = fileOf([invoice({ status: 'PAID', date: '2026-12-10', quoteId: 'q1', payments: [pay(1000, '2026-12-10', 'Virement Bancaire')] } as never)], [quote({ status: 'CONVERTI' as never })])
    const events = clientTimeline(who, file)
    expect(events.map((event) => event.kind)).toEqual(['payment', 'invoice', 'quote', 'created'])
    expect(plain(events[0].text)).toMatch(/^1 000 FCFA par virement bancaire, FAC-\d+\/ADS\/2026 soldée$/)
    expect(events[1].text).toContain('issue du devis DEV-001/ADS/2026')
    expect(events[2].text).toContain(', accepté')
  })
  it('date la relation du premier document ou de la fiche', () => {
    const { file } = fileOf([])
    expect(clientSince(client(), file, TODAY)).toEqual({ value: '2', unit: 'ans', note: 'Depuis mars 2024' })
    expect(clientSince(client({ createdAt: '2026-12-30T08:00:00.000Z' }), file, TODAY)?.value).toBe("Aujourd'hui")
    expect(clientSince(client({ createdAt: undefined }), file, TODAY)).toBeNull()
  })
  it('résume le carnet : qui doit, et combien', () => {
    expect(clientsHeadline({ total: 0, due: 0, overdue: 0, amount: 0 })).toMatch(/s'afficheront ici/)
    expect(clientsHeadline({ total: 8, due: 0, overdue: 0, amount: 0 })).toBe("Aucun client ne vous doit d'argent.")
    expect(plain(clientsHeadline({ total: 8, due: 3, overdue: 1, amount: 45000 }))).toBe('Trois clients vous doivent 45 000 FCFA, un est en retard.')
    expect(plain(clientsHeadline({ total: 8, due: 1, overdue: 1, amount: 45000 }))).toBe("Un client vous doit 45 000 FCFA, l'échéance est dépassée.")
  })
})

describe('Éditeurs de facture et de devis', () => {
  const services = [
    { id: 's1', name: 'Extincteur', unitPrice: 5000, trackStock: 1, stockQuantity: 3 },
    { id: 's2', name: 'Audit', unitPrice: 9000, trackStock: 0 },
  ] as unknown as Service[]
  const line = (serviceId: string, description: string, quantity: number): DraftItem => ({ id: `${serviceId}-${quantity}`, serviceId, description, quantity, unitPrice: 100, total: 100 * quantity })
  const errors = (over: Partial<Parameters<typeof documentDraftErrors>[1]>) =>
    documentDraftErrors('facture', { client: { status: 'active' } as Client, date: TODAY, secondaryDate: '2027-01-29', items: [line('s2', 'Audit', 1)], discount: 0, subtotal: 100, ...over }, services)

  it('l’étape en cours est la première qui reste à compléter', () => {
    expect(currentDraftStep(errors({ client: null }))).toBe('client')
    expect(currentDraftStep(errors({ items: [line('s2', '', 1)] }))).toBe('articles')
    expect(currentDraftStep(errors({}))).toBe('final')
    expect(currentDraftStep(errors({ client: { status: 'inactive' } as Client }))).toBe('client')
  })
  it('regroupe les sorties de stock par article et n’alerte que sur ce qui manque', () => {
    const items = [line('s1', 'Extincteur', 2), line('s1', 'Extincteur', 2), line('s2', 'Audit', 5)]
    expect(stockLeaving(items, services)).toEqual([{ name: 'Extincteur', requested: 4, available: 3 }])
    expect(stockShortages(items, services)).toHaveLength(1)
    expect(stockShortages([line('s1', 'Extincteur', 3)], services)).toEqual([])
  })
  it('écrit les taxes appliquées à côté de leur montant', () => {
    expect([appliedTaxNames({ css: true, tps: false, tva: true }), appliedTaxNames({ css: false, tps: false, tva: false }), appliedTaxNames({ css: true, tps: true, tva: true })]).toEqual(['CSS et TVA', '', 'CSS, TPS et TVA'])
  })
})

describe('Services et stock', () => {
  it('compte une facture une seule fois par service, sans les brouillons ni les annulées', () => {
    const items = [{ serviceId: 's1' }, { serviceId: 's1' }, { serviceId: 's2' }] as never
    const usage = buildServiceUsage([
      invoice({ date: '2026-02-01', items }),
      invoice({ date: '2026-05-01', items: [{ serviceId: 's1' }] as never }),
      invoice({ status: 'draft' as never, date: '2026-12-01', items }),
      invoice({ status: 'cancelled' as never, date: '2026-12-02', items }),
    ])
    expect(usage.get('s1')).toEqual({ invoiceCount: 2, lastOn: '2026-05-01' })
    expect(usage.get('s2')).toEqual({ invoiceCount: 1, lastOn: '2026-02-01' })
    expect(usage.has('s3')).toBe(false)
  })
  it('écrit l’unité seulement quand elle est particulière', () => {
    expect([stockUnitSuffix(null), stockUnitSuffix('Unité'), stockUnitSuffix('Lot')]).toEqual(['en stock', 'en stock', 'Lot en stock'])
  })
})

describe('Livre des comptes : l’argent là où il est', () => {
  const entry = (over: Record<string, unknown>) => ({ id: 'e', type: 'IN', amount: 100, category: 'Ventes', paymentMethod: 'Espèces', description: 'Vente', date: TODAY, ...over }) as never

  it('range chaque mode de règlement dans son compte', () => {
    expect(['Virement Bancaire', 'Chèque', 'Airtel Money', 'Moov Money', 'Espèces', 'Cash', 'Compensation', null].map(ledgerAccountOf)).toEqual(['bank', 'bank', 'mobile', 'mobile', 'cash', 'cash', 'other', 'other'])
  })
  it('les trois comptes habituels restent affichés à zéro, « Autres règlements » seulement s’il sert', () => {
    const rows = [
      { month: '2026-10', paymentMethod: 'Espèces', net: 1000 },
      { month: '2026-12', paymentMethod: 'Espèces', net: -400 },
      { month: '2026-11', paymentMethod: 'Virement', net: 5000 },
    ]
    const accounts = buildLedgerAccounts(rows as never, TODAY, 3)
    expect(accounts.map(({ key, balance }) => [key, balance])).toEqual([['bank', 5000], ['mobile', 0], ['cash', 600]])
    expect(accounts[2].trend).toEqual([1000, 1000, 600])
    expect(accounts[2].trend.at(-1)).toBe(accounts[2].balance)
    expect(buildLedgerAccounts([{ month: '2026-12', paymentMethod: 'Compensation', net: 5 }] as never, TODAY).map((account) => account.key)).toContain('other')
    // Une écriture ancienne compte dans le solde de départ de la courbe.
    expect(buildLedgerAccounts([{ month: '2019-01', paymentMethod: 'Espèces', net: 70 }] as never, TODAY, 2)[2].trend).toEqual([70, 70])
  })
  it('filtre par sens, compte et catégorie à la fois', () => {
    const entries = [entry({ id: 'a' }), entry({ id: 'b', type: 'OUT', paymentMethod: 'Virement', category: 'Loyer' }), entry({ id: 'c', paymentMethod: 'Airtel Money' })]
    const ids = (view: Partial<Parameters<typeof filterLedgerEntries>[1]>) => filterLedgerEntries(entries, { type: 'ALL', account: 'all', category: 'all', search: '', ...view }).map((e) => e.id)
    expect([ids({}), ids({ type: 'IN' }), ids({ account: 'bank' }), ids({ account: 'mobile', type: 'OUT' }), ids({ category: 'Loyer' })]).toEqual([['a', 'b', 'c'], ['a', 'c'], ['b'], [], ['b']])
  })
  it('réunit les petites dépenses, mais n’en cache jamais une seule', () => {
    const outs = (count: number) => Array.from({ length: count }, (_, i) => entry({ type: 'OUT', category: `C${i}`, amount: 100 - i }))
    expect(expensesByCategory(outs(6)).parts).toHaveLength(6)
    const eight = expensesByCategory(outs(8))
    expect(eight.parts).toHaveLength(6)
    expect(eight.parts.at(-1)).toEqual({ category: null, amount: 95 + 94 + 93, merged: 3 })
    expect(eight.total).toBe(eight.parts.reduce((sum, part) => sum + part.amount, 0))
  })
  it('montre d’abord le client d’un règlement, le libellé d’une écriture saisie', () => {
    expect(ledgerEntryTitle(entry({ linkedPaymentId: 'p', counterparty: 'Alpha', description: 'Règlement FAC-012/GM/2026-E8EA' }))).toEqual({ title: 'Alpha', detail: 'Règlement FAC-012/GM/2026' })
    expect(ledgerEntryTitle(entry({ description: 'Loyer', category: 'Charges', counterparty: 'SCI' }))).toEqual({ title: 'Loyer', detail: 'Charges, SCI' })
    expect(ledgerEntryTitle(entry({ description: '', category: '' })).title).toBe('Sans libellé')
  })
  it('passe d’un mois à l’autre, y compris au changement d’année', () => {
    expect(shiftPeriod({ year: '2026', month: '12', day: '' }, 1)).toEqual({ year: '2027', month: '01', day: '' })
    expect(shiftPeriod({ year: '2027', month: '01', day: '' }, -1)).toEqual({ year: '2026', month: '12', day: '' })
    expect(shiftPeriod({ year: 'all', month: 'all', day: '' }, 1)).toBeNull()
    expect(ledgerPeriodBounds({ year: '2028', month: '02', day: '' })).toEqual({ start: '2028-02-01', end: '2028-02-29' })
  })
})
