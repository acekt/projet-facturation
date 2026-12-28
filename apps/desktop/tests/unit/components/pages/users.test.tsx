import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { vi, describe, it, expect, beforeEach } from 'vitest'
import { UsersPage } from '@/components/pages/users'
import { useStore } from '@/lib/store'
import '@testing-library/jest-dom'
import React from 'react'

// Mock des composants UI pour simplifier
vi.mock('@workspace/ui/components/card', () => ({
  Card: ({ children }: any) => <div data-testid="card">{children}</div>,
  CardHeader: ({ children }: any) => <div data-testid="card-header">{children}</div>,
  CardTitle: ({ children }: any) => <div data-testid="card-title">{children}</div>,
  CardDescription: ({ children }: any) => <div data-testid="card-desc">{children}</div>,
  CardContent: ({ children }: any) => <div data-testid="card-content">{children}</div>,
}))
vi.mock('@workspace/ui/components/button', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@workspace/ui/components/button')>()),
  Button: ({ children, onClick, disabled, className }: any) => (
    <button data-testid="button" onClick={onClick} disabled={disabled} className={className}>{children}</button>
  ),
}))
vi.mock('@workspace/ui/components/dropdown-menu', () => ({
  DropdownMenu: ({ children }: any) => <div>{children}</div>,
  DropdownMenuTrigger: ({ children, disabled }: any) => <div data-testid="dropdown-trigger" onClick={(e) => { if(!disabled) e.currentTarget.nextElementSibling?.classList.toggle('hidden') }} data-disabled={disabled}>{children}</div>,
  DropdownMenuContent: ({ children }: any) => <div data-testid="dropdown-content" className="hidden">{children}</div>,
  DropdownMenuItem: ({ children, onClick, className }: any) => <div data-testid={className?.includes('text-destructive') ? 'dropdown-item-delete' : 'dropdown-item'} onClick={onClick}>{children}</div>,
  DropdownMenuSeparator: () => <hr data-testid="dropdown-separator" />,
}))
vi.mock('@workspace/ui/components/dialog', () => ({
  Dialog: ({ children, open, onOpenChange }: any) => (open ? <div data-testid="dialog">{children}</div> : null),
  DialogContent: ({ children }: any) => <div>{children}</div>,
  DialogHeader: ({ children }: any) => <div>{children}</div>,
  DialogTitle: ({ children }: any) => <div>{children}</div>,
  DialogDescription: ({ children }: any) => <div>{children}</div>,
  DialogFooter: ({ children }: any) => <div>{children}</div>,
}))

vi.mock('@workspace/ui/components/input', () => ({
  Input: ({ onChange, value, id, 'data-testid': testId, placeholder }: any) => (
    <input id={id} data-testid={testId || (id === 'delete-user-name' ? 'delete-input' : 'input')} onChange={onChange} value={value} placeholder={placeholder} />
  ),
}))

vi.mock('@workspace/ui/components/table', () => ({
  Table: ({ children }: any) => <table>{children}</table>,
  TableHeader: ({ children }: any) => <thead>{children}</thead>,
  TableBody: ({ children }: any) => <tbody>{children}</tbody>,
  TableRow: ({ children }: any) => <tr>{children}</tr>,
  TableHead: ({ children }: any) => <th>{children}</th>,
  TableCell: ({ children }: any) => <td>{children}</td>,
}))

vi.mock('@workspace/ui/components/badge', () => ({
  Badge: ({ children }: any) => <span>{children}</span>,
}))

vi.mock('@workspace/ui/components/empty-state', () => ({
  EmptyState: ({ title }: any) => <div data-testid="empty-state">{title}</div>
}))

vi.mock('@/lib/store', () => ({
  useStore: vi.fn(),
}))

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  }
}))

vi.mock('@workspace/ui/components/pagination-custom', () => ({
  Pagination: () => <div data-testid="pagination">Pagination</div>
}))

// Fix ResizeObserver not being defined in jsdom
global.ResizeObserver = class ResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

const mockStore = (state: any) => {
  return vi.mocked(useStore).mockImplementation((selector: any) => selector(state))
}

// Mock des Server Actions
export const deleteUserActionMock = vi.fn().mockImplementation(() =>
  new Promise(resolve => setTimeout(() => resolve({ success: true }), 100))
)
export const getUsersActionMock = vi.fn().mockImplementation(() =>
  Promise.resolve({
    success: true,
    data: [{ id: '1', name: 'User 1', email: 'test@example.com', role: 'user', is_active: 1, created_at: new Date().toISOString() }],
  })
)

vi.mock('@/app/actions/user.actions', () => ({
  getUsers: () => getUsersActionMock(),
  deleteUser: (...args: any[]) => deleteUserActionMock(...args),
  createUser: vi.fn().mockResolvedValue({ success: true }),
  updateUser: vi.fn().mockResolvedValue({ success: true }),
}))

describe('UsersPage Component', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('prevents double submission when deleting user', async () => {
    const user = userEvent.setup()

    mockStore({
      user: { role: 'admin' }, // Must be admin to view/manage users
      users: [{ id: '1', name: 'User 1', email: 'test@example.com', role: 'user', is_active: 1, created_at: new Date().toISOString() }],
      setUsers: vi.fn(),
      updateUser: vi.fn(),
      removeUser: vi.fn(),
    })

    render(<UsersPage onCreateUser={vi.fn()} onEditUser={vi.fn()} />)

    // Wait for fetch to complete and render the user
    await waitFor(() => {
      expect(screen.getAllByTestId('dropdown-trigger').length).toBeGreaterThan(0)
    })

    const dropdownTrigger = screen.getAllByTestId('dropdown-trigger')[0]
    await user.click(dropdownTrigger)

    const deleteOption = screen.getByTestId('dropdown-item-delete')
    await user.click(deleteOption)

    // Delete dialog appears, requires typing name
    const dialog = screen.getByRole('alertdialog')
    expect(dialog).toBeInTheDocument()

    const input = screen.getByTestId('delete-input')
    await user.type(input, 'User 1')

    const confirmButtons = screen.getAllByTestId('button') as HTMLButtonElement[];
    // Find the one that's not 'Annuler' and not disabled
    const confirmButton = confirmButtons.find(b => !b.textContent?.includes('Annuler') && !b.disabled && b.textContent?.includes('Supprimer'))

    if (confirmButton) {
      fireEvent.click(confirmButton)
      fireEvent.click(confirmButton)
      fireEvent.click(confirmButton)
    }

    await waitFor(() => {
      expect(deleteUserActionMock).toHaveBeenCalledTimes(1)
    })
  })

  it('hides sensitive buttons for non-admin users (Visual RBAC)', async () => {
    mockStore({
      user: { role: 'user' }, // Not admin
      users: [{ id: '1', name: 'User 1', email: 'test@example.com', role: 'user', isActive: true, createdAt: new Date().toISOString() }],
      setUsers: vi.fn(),
      updateUser: vi.fn(),
      removeUser: vi.fn(),
    })

    render(<UsersPage onCreateUser={vi.fn()} onEditUser={vi.fn()} />)

    // User should see visual warning about read-only mode
    expect(screen.getByText(/Vous êtes en mode lecture seule \(Opérateur\)/i)).toBeInTheDocument()

    // Add User button should be disabled for non-admin
    const addButton = screen.getByText('Nouvel utilisateur')
    expect(addButton).toBeDisabled()
  })

  it('renders 2000 users efficiently (Performance)', async () => {
    const users = Array.from({ length: 2000 }, (_, i) => ({
      id: `user-${i}`,
      name: `User ${i}`,
      email: `user${i}@example.com`,
      role: 'user',
      isActive: true,
      createdAt: new Date().toISOString()
    }))

    mockStore({
      user: { role: 'admin' },
      users,
      setUsers: vi.fn(),
      updateUser: vi.fn(),
      removeUser: vi.fn(),
    })

    global.fetch = vi.fn().mockImplementation(() =>
      Promise.resolve({
        ok: true,
        json: () => Promise.resolve(users),
      })
    )

    const start = performance.now()
    render(<UsersPage onCreateUser={vi.fn()} onEditUser={vi.fn()} />)

    // Wait for the data to be fetched and rendered
    await waitFor(() => {
      expect(screen.getByText('User 0')).toBeInTheDocument()
    })

    const end = performance.now()

    // The component might not paginate yet if we don't have pagination configured in UsersPage
    // but React should be able to render 2000 items in less than 500ms
    // If not, there might be a performance issue
    expect(end - start).toBeLessThan(1500) // Keep it reasonable for JS DOM
  })
})
