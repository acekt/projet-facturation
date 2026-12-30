// @vitest-environment jsdom
/** Refonte visuelle (ADR-0109) : écran de connexion. Un message reste à l'écran, un compte retenu se choisit sans être retapé. */
import '@testing-library/jest-dom/vitest'
import * as React from 'react'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import LoginClient from '@/app/login/login-client'
import { loginUser } from '@/app/actions/auth.actions'
import { readRememberedAccounts, rememberAccount } from '@/lib/auth/remembered-accounts'
import { useStore } from '@/lib/store'
import { installPointerSupport } from '../../helpers/list-page'

const push = vi.fn()
let query = ''
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  useSearchParams: () => params(),
  usePathname: () => '/login',
}))
const router = { push: (path: string) => push(path), replace: vi.fn(), prefetch: vi.fn() }
let cached: { query: string; value: URLSearchParams } | null = null
/** Comme Next : le même objet tant que l'adresse ne change pas. */
const params = () => (cached?.query === query ? cached : (cached = { query, value: new URLSearchParams(query) })).value

vi.mock('@/app/actions/auth.actions', () => ({ loginUser: vi.fn(), syncSupabaseSession: vi.fn() }))
vi.mock('@/app/actions/sync.actions', () => ({ ensureCloudAccountAction: vi.fn() }))
vi.mock('@/lib/auth/supabaseSession', () => ({ supabaseSession: { ensureEnabled: vi.fn(async () => false), login: vi.fn(), logout: vi.fn() } }))
vi.mock('@/components/layout/update-button', () => ({ UpdateButton: () => null }))
vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { info: vi.fn(), warning: vi.fn(), success: vi.fn(), error: vi.fn() }) }))

const answer = (result: unknown) => vi.mocked(loginUser).mockResolvedValue(result as never)
const accepted = (over = {}) => answer({ success: true, data: { user: { id: 'u1', name: 'Awa Démo', email: 'awa@example.invalid', role: 'admin', ...over } } })

beforeAll(installPointerSupport)
beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  query = ''
  useStore.setState({ user: null } as never)
})
afterEach(cleanup)

const identifier = () => screen.getByRole('textbox', { name: 'E-mail ou identifiant' })
const password = () => screen.getByLabelText('Mot de passe')
const submit = () => userEvent.click(screen.getByRole('button', { name: 'Se connecter' }))

describe('Connexion', () => {
  it('dit quel champ manque et y place le curseur, sans interroger le serveur', async () => {
    render(<LoginClient />)
    await submit()
    expect(screen.getByRole('alert')).toHaveTextContent('Saisissez votre e-mail ou votre identifiant.')
    expect(identifier()).toHaveFocus()
    await userEvent.type(identifier(), 'awa')
    await submit()
    expect(screen.getByRole('alert')).toHaveTextContent('Saisissez votre mot de passe.')
    expect(password()).toHaveFocus()
    expect(loginUser).not.toHaveBeenCalled()
  })

  it('un refus reste affiché et rend la main sur le mot de passe', async () => {
    answer({ success: false, error: 'Identifiants invalides' })
    render(<LoginClient />)
    await userEvent.type(identifier(), 'awa')
    await userEvent.type(password(), 'Mauvais123{Enter}')
    expect(await screen.findByRole('alert')).toHaveTextContent('E-mail, identifiant ou mot de passe incorrect.')
    await waitFor(() => expect(password()).toHaveFocus())
    expect(screen.getByRole('button', { name: 'Se connecter' })).toBeEnabled()
    expect(push).not.toHaveBeenCalled()
  })

  it('« Retenir mon identifiant » garde le nom et le rôle, jamais le mot de passe', async () => {
    accepted()
    render(<LoginClient />)
    await userEvent.type(identifier(), ' awa ')
    await userEvent.type(password(), 'Secret1234')
    await userEvent.click(screen.getByRole('checkbox', { name: 'Retenir mon identifiant' }))
    await submit()
    await waitFor(() => expect(push).toHaveBeenCalledWith('/'))
    expect(loginUser).toHaveBeenCalledWith({ username: 'awa', password: 'Secret1234' })
    expect(readRememberedAccounts()).toEqual([{ identifier: 'awa', name: 'Awa Démo', role: 'admin' }])
    expect(JSON.stringify({ ...localStorage })).not.toContain('Secret1234')
  })

  it('sans la case, rien n’est retenu', async () => {
    accepted()
    render(<LoginClient />)
    await userEvent.type(identifier(), 'awa')
    await userEvent.type(password(), 'Secret1234{Enter}')
    await waitFor(() => expect(push).toHaveBeenCalledWith('/'))
    expect(readRememberedAccounts()).toEqual([])
  })

  it('un compte de la plateforme est renvoyé vers le Hub', async () => {
    accepted({ role: 'superadmin' })
    render(<LoginClient />)
    await userEvent.type(identifier(), 'plateforme')
    await userEvent.type(password(), 'Secret1234{Enter}')
    expect(await screen.findByRole('alert')).toHaveTextContent(/connectez-vous au Hub/)
    expect(push).not.toHaveBeenCalled()
  })
})

describe('Comptes retenus sur ce poste', () => {
  beforeEach(() => {
    rememberAccount({ identifier: 'koffi', name: 'Koffi Démo', role: 'user' })
    rememberAccount({ identifier: 'awa', name: 'Awa Démo', role: 'admin' })
  })
  const accountButton = () => screen.getByRole('button', { name: /^Compte / })

  it('le dernier utilisé est déjà choisi : il ne reste que le mot de passe', async () => {
    accepted()
    render(<LoginClient />)
    expect(accountButton()).toHaveAccessibleName('Compte Awa Démo Administrateur')
    expect(screen.queryByRole('textbox', { name: 'E-mail ou identifiant' })).toBeNull()
    await waitFor(() => expect(password()).toHaveFocus())
    await userEvent.type(password(), 'Secret1234{Enter}')
    await waitFor(() => expect(loginUser).toHaveBeenCalledWith({ username: 'awa', password: 'Secret1234' }))
  })

  it('changer de compte vide le mot de passe et y ramène le curseur', async () => {
    render(<LoginClient />)
    await userEvent.type(password(), 'Secret1234')
    await userEvent.click(accountButton())
    await userEvent.click(await screen.findByRole('button', { name: /^(KD )?Koffi Démo/ }))
    expect(accountButton()).toHaveAccessibleName('Compte Koffi Démo Opérateur')
    expect(password()).toHaveValue('')
    await waitFor(() => expect(password()).toHaveFocus())
  })

  it('« Utiliser un autre compte » rend le champ, puis on peut revenir à la liste', async () => {
    render(<LoginClient />)
    await userEvent.click(accountButton())
    await userEvent.click(await screen.findByRole('button', { name: 'Utiliser un autre compte' }))
    await waitFor(() => expect(identifier()).toHaveFocus())
    expect(identifier()).toHaveValue('')
    await userEvent.click(screen.getByRole('button', { name: 'Revenir aux comptes de ce poste' }))
    expect(accountButton()).toBeInTheDocument()
  })

  it('retirer le compte affiché passe au suivant', async () => {
    render(<LoginClient />)
    await userEvent.click(accountButton())
    await userEvent.click(await screen.findByRole('button', { name: 'Retirer Awa Démo de cette liste' }))
    expect(accountButton()).toHaveAccessibleName('Compte Koffi Démo Opérateur')
    expect(readRememberedAccounts().map((account) => account.identifier)).toEqual(['koffi'])
  })
})

describe('Retours sur cet écran', () => {
  it('une session expirée est une information, un accès refusé une erreur ; l’adresse est nettoyée', async () => {
    query = 'error=session_expired'
    window.history.replaceState({}, '', '/login?error=session_expired')
    const view = render(<LoginClient />)
    expect(await screen.findByRole('status')).toHaveTextContent('Votre session a expiré.')
    expect(window.location.search).toBe('')
    view.unmount()
    query = 'error=forbidden'
    render(<LoginClient />)
    expect(await screen.findByRole('alert')).toHaveTextContent("Ce compte n'a pas accès à cette application.")
  })
})
