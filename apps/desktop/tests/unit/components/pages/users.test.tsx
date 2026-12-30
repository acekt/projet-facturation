import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import '@testing-library/jest-dom'
import React from 'react'
import { UsersPage } from '@/components/pages/users'
import { useStore } from '@/lib/store'
import { installPointerSupport, openFilters, openRowMenu, rowTitles } from '../../../helpers/list-page'

const actions = vi.hoisted(() => ({ getUsers: vi.fn(), updateUser: vi.fn(), deleteUser: vi.fn() }))

vi.mock('@/lib/store', () => ({ useStore: vi.fn() }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('@/app/actions/user.actions', () => actions)
// L'aperçu répète le premier compte de la liste : il a ses propres tests.
vi.mock('@/components/pages/users/UserPreview', () => ({ UserPreview: () => null }))

const account = (id: string, name: string, extra: Record<string, unknown> = {}) => ({
  id, name, email: `${id}@example.invalid`, role: 'user', is_active: 1, created_at: '2026-01-05T08:00:00.000Z', ...extra,
})

const mockStore = (state: Record<string, unknown>) =>
  vi.mocked(useStore).mockImplementation((selector: any) =>
    selector({ invoices: [], quotes: [], user: { id: 'admin-1', role: 'admin' }, setUsers: vi.fn(), updateUser: vi.fn(), removeUser: vi.fn(), ...state })
  )

const renderPage = () => render(<UsersPage onCreateUser={vi.fn()} onEditUser={vi.fn()} />)

describe('Page Utilisateurs', () => {
  beforeAll(installPointerSupport)
  beforeEach(() => {
    vi.clearAllMocks()
    actions.getUsers.mockResolvedValue({ success: true, data: [] })
    actions.deleteUser.mockImplementation(() => new Promise((resolve) => setTimeout(() => resolve({ success: true }), 100)))
  })
  afterEach(cleanup)

  it('demande le nom avant de supprimer, et ne supprime qu’une fois', async () => {
    const user = userEvent.setup()
    const removeUser = vi.fn()
    mockStore({ users: [account('1', 'Koffi Démo')], removeUser })
    renderPage()

    const menu = await openRowMenu(user, "Actions de l'utilisateur Koffi Démo")
    await menu.choose('Supprimer')
    const dialog = within(await screen.findByRole('alertdialog'))
    const confirm = dialog.getByRole('button', { name: 'Supprimer' })
    expect(confirm).toBeDisabled()
    await user.type(dialog.getByRole('textbox'), 'Koffi Démo')
    fireEvent.click(confirm)
    fireEvent.click(confirm)
    fireEvent.click(confirm)

    // Le compte quitte la liste : avant, il y restait jusqu'au rechargement.
    await waitFor(() => expect(removeUser).toHaveBeenCalledWith('1'))
    expect(actions.deleteUser).toHaveBeenCalledTimes(1)
  })

  it('sur son propre compte, un administrateur ne peut ni le désactiver ni le supprimer', async () => {
    const user = userEvent.setup()
    mockStore({ users: [account('admin-1', 'Awa Démo', { role: 'admin' })] })
    renderPage()
    const menu = await openRowMenu(user, "Actions de l'utilisateur Awa Démo")
    expect(menu.actions).toEqual(['Modifier'])
  })

  it('un opérateur voit la liste en lecture seule', () => {
    mockStore({ users: [account('1', 'Koffi Démo')], user: { id: '1', role: 'user' } })
    renderPage()
    expect(screen.getByText(/Vous êtes en mode lecture seule \(Opérateur\)/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Nouvel utilisateur' })).toBeDisabled()
    expect(screen.getByRole('button', { name: "Actions de l'utilisateur Koffi Démo" })).toBeDisabled()
    expect(actions.getUsers).not.toHaveBeenCalled()
  })

  it('filtre par rôle et par accès, les nombres d’un filtre tenant compte de l’autre', async () => {
    const user = userEvent.setup()
    mockStore({ users: [account('1', 'Awa Démo', { role: 'admin' }), account('2', 'Koffi Démo'), account('3', 'Nadia Démo', { is_active: 0 })] })
    renderPage()
    const filters = await openFilters(user)
    expect(filters.labels('Rôle')).toEqual(['Tous 3', 'Administrateurs 1', 'Opérateurs 2'])
    await filters.choose('Rôle', 'Opérateurs')
    expect(filters.labels('Accès')).toEqual(['Tous 2', 'Actifs 1', 'Désactivés 1'])
    await filters.choose('Accès', 'Désactivés')
    await filters.close()
    expect(screen.getByText('1 utilisateur')).toBeInTheDocument()
    expect(within(screen.getByRole('table', { name: 'Utilisateurs' })).getByText('Désactivé')).toBeInTheDocument()
  })

  it('n’affiche qu’une page quand l’entreprise compte 2 000 comptes', () => {
    mockStore({ users: Array.from({ length: 2000 }, (_, i) => account(`u-${i}`, `Compte ${i}`)) })
    const start = performance.now()
    renderPage()
    expect(performance.now() - start).toBeLessThan(2500)
    expect(rowTitles('Utilisateurs').length).toBeLessThanOrEqual(30)
  })
})
