// @vitest-environment jsdom
/** Refonte visuelle (ADR-0109) : comportement des composants communs, sans dépendre de leur apparence. */
import '@testing-library/jest-dom/vitest'
import * as React from 'react'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { FileText } from 'lucide-react'
import { FilterCards } from '@workspace/ui/components/filter-cards'
import { LeadCell, moveBetweenRows } from '@workspace/ui/components/list-row'
import { ConfirmDialog } from '@/components/features/common/ConfirmDialog'
import { FieldRow } from '@/components/features/common/FieldRow'
import { FormDialog } from '@/components/features/common/FormDialog'
import { QuantityField } from '@/components/features/common/QuantityField'
import { QuickChoices } from '@/components/features/common/QuickChoices'
import { SearchPicker } from '@/components/features/common/SearchPicker'
import { SwitchRow } from '@/components/features/common/SwitchRow'
import { TaxesPopover } from '@/components/features/common/TaxesPopover'
import { PaymentDelayCard } from '@/components/pages/clients/PaymentDelayCard'
import { readLogoFile } from '@/lib/utils/logo-file'
import { installPointerSupport } from '../../helpers/list-page'

beforeAll(installPointerSupport)
afterEach(cleanup)

const plain = (text: string | null) => (text ?? '').replace(/[\u202f\u00a0]/g, ' ')

describe('Filtres en cartes', () => {
  const options = [
    { value: 'all', label: 'Toutes', count: 12, icon: FileText },
    { value: 'overdue', label: 'En retard', count: 3, icon: FileText },
  ]
  it('une carte active, la rechoisir revient à tout afficher', async () => {
    const onValueChange = vi.fn()
    const view = render(<FilterCards label="État des factures" options={options} value="all" onValueChange={onValueChange} />)
    const cards = () => within(screen.getByRole('group', { name: 'État des factures' })).getAllByRole('button')
    expect(cards().map((card) => card.getAttribute('aria-pressed'))).toEqual(['true', 'false'])
    await userEvent.click(cards()[1])
    expect(onValueChange).toHaveBeenLastCalledWith('overdue')
    view.rerender(<FilterCards label="État des factures" options={options} value="overdue" onValueChange={onValueChange} />)
    await userEvent.click(cards()[1])
    expect(onValueChange).toHaveBeenLastCalledWith('all')
  })
})

describe('Lignes d’une liste', () => {
  it('un seul arrêt du clavier par ligne, les flèches passent de l’une à l’autre', async () => {
    const onOpen = vi.fn()
    render(
      <table>
        <tbody onKeyDown={moveBetweenRows}>
          {['Alpha', 'Bravo', 'Charlie'].map((name) => (
            <tr key={name}><LeadCell title={name} onOpen={() => onOpen(name)} selected={name === 'Bravo'} /></tr>
          ))}
        </tbody>
      </table>
    )
    const row = (name: string) => screen.getByRole('button', { name })
    expect(row('Bravo')).toHaveAttribute('aria-current', 'true')
    row('Alpha').focus()
    await userEvent.keyboard('{ArrowDown}{ArrowDown}{ArrowDown}')
    expect(row('Charlie')).toHaveFocus()
    await userEvent.keyboard('{ArrowUp}{Enter}')
    expect(onOpen).toHaveBeenCalledExactlyOnceWith('Bravo')
  })
})

describe('Quantité d’une ligne', () => {
  function Field({ decimals = false }: { decimals?: boolean }) {
    const [value, setValue] = React.useState(2)
    return <QuantityField line={3} value={value} onChange={setValue} decimals={decimals} />
  }
  it('au clavier ou d’un clic, jamais sous 1 avec le bouton moins', async () => {
    render(<Field />)
    const input = screen.getByRole('textbox', { name: 'Quantité, ligne 3' })
    await userEvent.click(screen.getByRole('button', { name: 'Un de plus, ligne 3' }))
    expect(input).toHaveValue('3')
    const less = screen.getByRole('button', { name: 'Un de moins, ligne 3' })
    await userEvent.click(less)
    await userEvent.click(less)
    expect(input).toHaveValue('1')
    expect(less).toBeDisabled()
    await userEvent.clear(input)
    await userEvent.type(input, '12')
    await userEvent.tab()
    expect(input).toHaveValue('12')
  })
  it('une prestation accepte des demi-journées, un article compté en stock non', async () => {
    const view = render(<Field decimals />)
    const type = async (text: string) => {
      const input = screen.getByRole('textbox')
      await userEvent.clear(input)
      await userEvent.type(input, text)
      await userEvent.tab()
      return (input as HTMLInputElement).value
    }
    expect(await type('1,5')).toBe('1,5')
    view.unmount()
    render(<Field />)
    expect(await type('1,5')).toBe('2')
  })
})

describe('Choix rapides', () => {
  it('dit lequel est actif, et n’en allume aucun pour une valeur libre', async () => {
    const onChange = vi.fn()
    const options = [{ value: 5, label: '5 %' }, { value: 10, label: '10 %' }, { value: 15, label: '15 %', disabled: true }]
    const view = render(<QuickChoices label="Remise" options={options} value={10} onChange={onChange} />)
    const states = () => screen.getAllByRole('button').map((button) => button.getAttribute('aria-pressed'))
    expect(states()).toEqual(['false', 'true', 'false'])
    await userEvent.click(screen.getByRole('button', { name: '5 %' }))
    await userEvent.click(screen.getByRole('button', { name: '15 %' }))
    expect(onChange).toHaveBeenCalledExactlyOnceWith(5)
    view.rerender(<QuickChoices label="Remise" options={options} value={null} onChange={onChange} />)
    expect(states()).toEqual(['false', 'false', 'false'])
  })
})

describe('Champ, interrupteur et taxes', () => {
  it('l’erreur et l’aide sont lues avec le champ', () => {
    render(<FieldRow id="nif" label="NIF" required hint="13 caractères" error="NIF incomplet">{(aria) => <input {...aria} />}</FieldRow>)
    const input = screen.getByRole('textbox', { name: /NIF/ })
    expect(input).toHaveAccessibleDescription('NIF incomplet 13 caractères')
    expect(input).toBeInvalid()
    expect(screen.getByRole('alert')).toHaveTextContent('NIF incomplet')
  })
  it('un interrupteur est nommé par son libellé et décrit par son effet', async () => {
    const onCheckedChange = vi.fn()
    render(<SwitchRow id="restock" label="Remettre en stock" hint="Les articles reviennent au stock" checked={false} onCheckedChange={onCheckedChange} />)
    const control = screen.getByRole('switch', { name: 'Remettre en stock' })
    expect(control).toHaveAccessibleDescription('Les articles reviennent au stock')
    await userEvent.click(screen.getByText('Remettre en stock'))
    expect(onCheckedChange).toHaveBeenCalledExactlyOnceWith(true)
  })
  it('chaque taxe montre ce qu’elle ajoute et se retire seule', async () => {
    const onTaxesChange = vi.fn()
    render(<TaxesPopover idPrefix="document" title="Taxes" hint="Sur ce document" totals={{ taxBase: 100_000, cssAmount: 1000, tpsAmount: 0, tvaAmount: 18_000 }} rates={{ cssRate: 1, tpsRate: 9.5, tvaRate: 18 }} taxes={{ css: true, tps: false, tva: true }} onTaxesChange={onTaxesChange} />)
    await userEvent.click(screen.getByRole('button', { name: 'Taxes' }))
    const tva = await screen.findByRole('switch', { name: /TVA \(18/ })
    expect(plain(document.getElementById(tva.getAttribute('aria-describedby')!)!.textContent)).toBe('18 000 FCFA')
    expect(screen.getByRole('switch', { name: /TPS \(9,5/ })).toHaveAccessibleDescription('Non appliquée')
    await userEvent.click(tva)
    expect(onTaxesChange).toHaveBeenCalledExactlyOnceWith({ css: true, tps: false, tva: false })
  })
})

describe('Fenêtres', () => {
  function Host({ onSubmit = () => undefined, isPending = false }: { onSubmit?: () => void; isPending?: boolean }) {
    const [open, setOpen] = React.useState(false)
    return (
      <>
        <button type="button">Avant</button>
        <button type="button" onClick={() => setOpen(true)}>Nouveau client</button>
        <FormDialog open={open} onOpenChange={setOpen} title="Nouveau client" submitLabel="Créer le client" pendingLabel="Création…" isPending={isPending} onSubmit={(event) => { event.preventDefault(); onSubmit() }}>
          <label>Nom <input autoFocus /></label>
        </FormDialog>
      </>
    )
  }

  it('Entrée enregistre, Échap ferme, et le curseur revient sur le bouton d’origine', async () => {
    const onSubmit = vi.fn()
    render(<Host onSubmit={onSubmit} />)
    const opener = screen.getByRole('button', { name: 'Nouveau client' })
    await userEvent.click(opener)
    const field = await screen.findByRole('textbox', { name: 'Nom' })
    await userEvent.type(field, 'Alpha{Enter}')
    expect(onSubmit).toHaveBeenCalledOnce()
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await waitFor(() => expect(opener).toHaveFocus())
  })

  it('une fenêtre ouverte par une autre rend le curseur au bouton de la première', async () => {
    function Page() {
      const [step, setStep] = React.useState<'none' | 'confirm' | 'result'>('none')
      return (
        <>
          <button type="button" onClick={() => setStep('confirm')}>Actions</button>
          <ConfirmDialog open={step === 'confirm'} onOpenChange={() => {}} title="Réinitialiser ?" description="…" confirmLabel="Réinitialiser" pendingLabel="…" onConfirm={async () => { await Promise.resolve(); setStep('result') }} />
          <FormDialog open={step === 'result'} onOpenChange={() => setStep('none')} title="Mot de passe temporaire" submitLabel="C'est noté" pendingLabel="…" isPending={false} onSubmit={(event) => event.preventDefault()}>
            <p>À transmettre</p>
          </FormDialog>
        </>
      )
    }
    render(<Page />)
    const opener = screen.getByRole('button', { name: 'Actions' })
    await userEvent.click(opener)
    await userEvent.click(await screen.findByRole('button', { name: 'Réinitialiser' }))
    await screen.findByText('Mot de passe temporaire')
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await waitFor(() => expect(opener).toHaveFocus())
  })

  it('pendant l’enregistrement, elle ne se ferme pas et ne renvoie rien', async () => {
    const view = render(<Host />)
    await userEvent.click(screen.getByRole('button', { name: 'Nouveau client' }))
    view.rerender(<Host isPending />)
    await userEvent.keyboard('{Escape}')
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Création…' })).toBeDisabled()
  })
  it('une confirmation ne part qu’une fois et reste ouverte si l’action échoue', async () => {
    let answer: (value: boolean) => void = () => undefined
    const onConfirm = vi.fn(() => new Promise<boolean>((resolve) => { answer = resolve }))
    const onOpenChange = vi.fn()
    render(<ConfirmDialog open onOpenChange={onOpenChange} title="Annuler la facture ?" description="Définitif." confirmLabel="Annuler la facture" pendingLabel="Annulation…" cancelLabel="Garder" onConfirm={onConfirm} />)
    const confirm = screen.getByRole('button', { name: 'Annuler la facture' })
    fireEvent.click(confirm)
    fireEvent.click(confirm)
    expect(onConfirm).toHaveBeenCalledOnce()
    await React.act(async () => answer(false))
    expect(onOpenChange).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Annuler la facture' }))
    await React.act(async () => answer(true))
    expect(onOpenChange).toHaveBeenCalledExactlyOnceWith(false)
  })
})

describe('Recherche dans une bulle', () => {
  const items = ['Alpha', 'Bravo', 'Charlie'].map((name) => ({ id: name, name }))
  function Picker({ onSelect }: { onSelect: (name: string) => void }) {
    return (
      <>
        <SearchPicker
          trigger={<button type="button">Choisir</button>}
          label="Rechercher un client"
          items={items}
          keyOf={(item) => item.id}
          matches={(item, query) => item.name.toLowerCase().includes(query.toLowerCase())}
          renderItem={(item) => item.name}
          isDisabled={(item) => item.name === 'Charlie'}
          onSelect={(item) => onSelect(item.name)}
          empty={(query) => `Aucun client pour « ${query} ».`}
          footer={(close, query) => <button type="button" onClick={close}>{`Nouveau client ${query}`}</button>}
          focusAfterSelect={() => document.getElementById('suite')}
        />
        <input id="suite" aria-label="Quantité" />
      </>
    )
  }
  it('on tape, on valide avec Entrée, et le curseur va au champ suivant', async () => {
    const onSelect = vi.fn()
    render(<Picker onSelect={onSelect} />)
    await userEvent.click(screen.getByRole('button', { name: 'Choisir' }))
    const search = await screen.findByPlaceholderText('Rechercher un client')
    await userEvent.type(search, 'bra{Enter}')
    expect(onSelect).toHaveBeenCalledExactlyOnceWith('Bravo')
    await waitFor(() => expect(screen.getByRole('textbox', { name: 'Quantité' })).toHaveFocus())
  })
  it('sans résultat, elle le dit et propose de créer ce qui a été tapé ; Échap rend le curseur au bouton', async () => {
    const onSelect = vi.fn()
    render(<Picker onSelect={onSelect} />)
    const opener = screen.getByRole('button', { name: 'Choisir' })
    await userEvent.click(opener)
    await userEvent.type(await screen.findByPlaceholderText('Rechercher un client'), 'zoulou')
    expect(screen.getByText('Aucun client pour « zoulou ».')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Nouveau client zoulou' })).toBeInTheDocument()
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(opener).toHaveFocus())
    expect(onSelect).not.toHaveBeenCalled()
  })
})

describe('Fichier de logo', () => {
  const logo = () => new File(['contenu'], 'logo.png', { type: 'image/png' })
  const decode = (works: boolean) =>
    Object.defineProperty(HTMLImageElement.prototype, 'decode', { configurable: true, value: () => (works ? Promise.resolve() : Promise.reject(new Error('illisible'))) })
  afterEach(() => { delete (HTMLImageElement.prototype as Partial<HTMLImageElement>).decode })

  it('une image abîmée est refusée tout de suite : les factures se seraient imprimées avec un logo vide', async () => {
    decode(false)
    expect(await readLogoFile(logo())).toEqual({ ok: false, error: 'Cette image est illisible. Choisissez un autre fichier.' })
    decode(true)
    expect(await readLogoFile(logo())).toMatchObject({ ok: true, dataUrl: expect.stringMatching(/^data:image\/png;base64,/) })
  })
  it('le format et le poids sont contrôlés avant la lecture', async () => {
    expect(await readLogoFile(new File(['x'], 'logo.gif', { type: 'image/gif' }))).toMatchObject({ ok: false, error: expect.stringContaining('Format non accepté') })
    expect(await readLogoFile(new File([new Uint8Array(1.6 * 1024 * 1024)], 'logo.png', { type: 'image/png' }))).toMatchObject({ ok: false, error: expect.stringContaining('trop lourd') })
  })
})

describe("Délai de paiement d'un client", () => {
  const delay = (id: string, days: number, allowed: number | null) => ({ id, number: `FAC-00${id}/ADS/2026`, issuedOn: '2026-08-31', settledOn: '2026-09-22', amount: 531543, days, allowed })

  it("une barre en retard dit de combien : payable à réception, elle est rouge même sous la ligne des 30 jours", async () => {
    const onOpen = vi.fn()
    render(<PaymentDelayCard delays={[delay('1', 22, 0), delay('2', 27, 30), delay('3', 5, null)]} todayIso="2026-12-30" onOpen={onOpen} />)
    const [late, inTime, withoutDueDate] = screen.getAllByRole('button')
    expect(late).toHaveTextContent('Échéance dépassée de 22 jours')
    expect(late).toHaveAccessibleName(/après l'échéance$/)
    for (const bar of [inTime, withoutDueDate]) expect(bar).not.toHaveTextContent('Échéance dépassée')
    await userEvent.click(inTime)
    expect(onOpen).toHaveBeenCalledWith('2')
  })
})
