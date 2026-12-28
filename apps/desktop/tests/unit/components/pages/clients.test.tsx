import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { vi, describe, it, expect, beforeEach } from 'vitest'
import { ClientsPage } from '@/components/pages/clients'
import { useStore } from '@/lib/store'
import '@testing-library/jest-dom'
import React from 'react'

// Mock des composants UI pour simplifier
vi.mock('@workspace/ui/components/card', () => ({
  Card: ({ children }: any) => <div data-testid="card">{children}</div>,
  CardContent: ({ children }: any) => <div data-testid="card-content">{children}</div>,
}))
vi.mock('@workspace/ui/components/button', () => ({
  Button: ({ children, onClick, disabled }: any) => (
    <button data-testid="button" onClick={onClick} disabled={disabled}>{children}</button>
  ),
}))
vi.mock('@workspace/ui/components/dropdown-menu', () => ({
  DropdownMenu: ({ children }: any) => <div>{children}</div>,
  DropdownMenuTrigger: ({ children }: any) => <div data-testid="dropdown-trigger" onClick={(e) => { e.currentTarget.nextElementSibling?.classList.toggle('hidden') }}>{children}</div>,
  DropdownMenuContent: ({ children }: any) => <div data-testid="dropdown-content" className="hidden">{children}</div>,
  DropdownMenuItem: ({ children, onClick, className }: any) => <div data-testid={className?.includes('text-destructive') ? 'dropdown-item-delete' : 'dropdown-item'} onClick={onClick}>{children}</div>,
  DropdownMenuSeparator: () => <hr data-testid="dropdown-separator" />,
}))
vi.mock('@workspace/ui/components/alert-dialog', () => ({
  AlertDialog: ({ children, open, onOpenChange }: any) => (open ? <div data-testid="alert-dialog">{children}</div> : null),
  AlertDialogContent: ({ children }: any) => <div>{children}</div>,
  AlertDialogHeader: ({ children }: any) => <div>{children}</div>,
  AlertDialogTitle: ({ children }: any) => <div>{children}</div>,
  AlertDialogDescription: ({ children }: any) => <div>{children}</div>,
  AlertDialogFooter: ({ children }: any) => <div>{children}</div>,
  AlertDialogCancel: ({ children, disabled }: any) => <button disabled={disabled}>{children}</button>,
  AlertDialogAction: ({ children, onClick, disabled, className }: any) => (
    <button data-testid="alert-dialog-action" onClick={onClick} disabled={disabled} className={className}>{children}</button>
  ),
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

vi.mock('@workspace/ui/components/empty-state', () => ({
  EmptyState: ({ title }: any) => <div data-testid="empty-state">{title}</div>
}))
vi.mock('@workspace/ui/components/select', () => ({
  Select: ({ children }: any) => <div data-testid="select-root">{children}</div>,
  SelectTrigger: ({ children, 'aria-label': ariaLabel }: any) => (
    <button data-testid="select-trigger" aria-label={ariaLabel}>{children}</button>
  ),
  SelectValue: ({ placeholder }: any) => <span>{placeholder}</span>,
  SelectContent: ({ children }: any) => <div data-testid="select-content">{children}</div>,
  SelectItem: ({ children, value }: any) => <div data-testid={`select-item-${value}`}>{children}</div>,
}))

// Fix ResizeObserver not being defined in jsdom
global.ResizeObserver = class ResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

// Mock des Server Actions
export const deleteClientMock = vi.fn().mockImplementation(() =>
  new Promise(resolve => setTimeout(() => resolve({ success: true }), 100))
)

vi.mock('@/app/actions/client.actions', () => ({
  getClients: vi.fn().mockResolvedValue({ success: true, data: [] }),
  createClient: vi.fn().mockResolvedValue({ success: true, data: {} }),
  updateClientAction: vi.fn().mockResolvedValue({ success: true, data: {} }),
  deleteClient: (...args: any[]) => deleteClientMock(...args),
}))

const mockStore = (state: any) => {
  return vi.mocked(useStore).mockImplementation((selector: any) => selector(state))
}

describe('ClientsPage Component', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('prevents double submission when deleting client', async () => {
    const user = userEvent.setup()
    const removeClientMock = vi.fn()

    mockStore({
      clients: [{ id: '1', name: 'Client 1', email: 'test@example.com', phone: '+241 01 02 03 04', address: '', createdAt: new Date().toISOString() }],
      invoices: [],
      user: { role: 'admin' },
      viewFormat: { clients: 'table' }, // Force view format that reveals the dropdown
      isDataLoaded: true,
      setClients: vi.fn(),
      addClient: vi.fn(),
      removeClient: removeClientMock,
      updateClient: vi.fn(),
      replaceClient: vi.fn(),
      setViewFormat: vi.fn(),
    })

    render(<ClientsPage />)

    const dropdownTrigger = screen.getAllByTestId('dropdown-trigger')[0]
    await user.click(dropdownTrigger)

    const deleteOption = screen.getByTestId('dropdown-item-delete')
    await user.click(deleteOption)

    const confirmButton = within(screen.getByTestId('alert-dialog')).getByRole('button', { name: 'Supprimer' })
    expect(confirmButton).toBeInTheDocument()

    // Click multiple times
    fireEvent.click(confirmButton)
    fireEvent.click(confirmButton)
    fireEvent.click(confirmButton)

    // Check that function is called exactly once after multiple clicks
    await waitFor(() => {
      expect(deleteClientMock).toHaveBeenCalledTimes(1)
      expect(removeClientMock).toHaveBeenCalledTimes(1)
    })
  })

  it('allows operators to create and edit clients while strictly forbidding deletion (Visual RBAC)', async () => {
    const user = userEvent.setup()
    mockStore({
      clients: [{ id: '1', name: 'Client 1', email: 'test@example.com', phone: '+241 01 02 03 04', address: '', createdAt: new Date().toISOString() }],
      invoices: [],
      user: { role: 'user' }, // Operator
      viewFormat: { clients: 'table' },
      isDataLoaded: true,
      setClients: vi.fn(),
      addClient: vi.fn(),
      removeClient: vi.fn(),
      updateClient: vi.fn(),
      replaceClient: vi.fn(),
      setViewFormat: vi.fn(),
    })

    render(<ClientsPage />)

    // Operator CAN create client
    expect(screen.getByText('Nouveau client')).toBeInTheDocument()

    // Operator CAN edit and view details via dropdown
    const dropdownTrigger = screen.getAllByTestId('dropdown-trigger')[0]
    await user.click(dropdownTrigger)

    expect(screen.getByText('Modifier')).toBeInTheDocument()
    expect(screen.getByText('Voir les détails')).toBeInTheDocument()

    // Operator CANNOT delete client
    expect(screen.queryByTestId('dropdown-item-delete')).not.toBeInTheDocument()
    expect(screen.queryByText('Supprimer')).not.toBeInTheDocument()
  })

  it('renders 2000 clients efficiently (Performance)', async () => {
    const clients = Array.from({ length: 2000 }, (_, i) => ({
      id: `client-${i}`,
      name: `Client ${i}`,
      email: `client${i}@example.com`,
      phone: '+241 01 02 03 04',
      address: '',
      createdAt: new Date().toISOString()
    }))

    mockStore({
      clients,
      invoices: [],
      user: { role: 'admin' },
      viewFormat: { clients: 'table' },
      isDataLoaded: true,
      setClients: vi.fn(),
      addClient: vi.fn(),
      removeClient: vi.fn(),
      updateClient: vi.fn(),
      replaceClient: vi.fn(),
      setViewFormat: vi.fn(),
    })

    const onRender = vi.fn()
    const start = performance.now()
    render(
      <React.Profiler id="ClientsPage" onRender={onRender}>
        <ClientsPage />
      </React.Profiler>
    )
    const end = performance.now()

    // The pagination should kick in and only render the first page
    // So the render time should be fast even with 2000 items in store
    expect(end - start).toBeLessThan(500) // Render should take less than 500ms under parallel load
    expect(screen.getByText('Client 0')).toBeInTheDocument()

    // Check render profiling: should render initially without excessive re-renders
    expect(onRender).toHaveBeenCalled()
    // Depending on specific React 18 behavior and internal state hooks,
    // we want to ensure we don't have an explosion of renders for 2000 items
    expect(onRender.mock.calls.length).toBeLessThan(5)

    // Verify it only renders a page size of items (assuming page size is e.g., 20 or similar, not 2000)
    // The items shown will be limited by pagination
    const displayedItems = screen.getAllByTestId('dropdown-trigger')
    expect(displayedItems.length).toBeLessThan(2000)
  })
})
