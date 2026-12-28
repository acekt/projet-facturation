import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { vi, describe, it, expect, beforeEach } from 'vitest'
import { ServicesPage } from '@/components/pages/services'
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

// Fix ResizeObserver and PointerCapture not being defined in jsdom
beforeAll(() => {
  if (!HTMLElement.prototype.hasPointerCapture) {
    HTMLElement.prototype.hasPointerCapture = () => false
  }
  if (!HTMLElement.prototype.releasePointerCapture) {
    HTMLElement.prototype.releasePointerCapture = () => {}
  }
  if (!HTMLElement.prototype.scrollIntoView) {
    HTMLElement.prototype.scrollIntoView = () => {}
  }
  global.ResizeObserver = class ResizeObserver {
    observe() { }
    unobserve() { }
    disconnect() { }
  }
})

// Mock des Server Actions
export const deleteServiceMock = vi.fn().mockImplementation(() =>
  new Promise(resolve => setTimeout(() => resolve({ success: true }), 100))
)

vi.mock('@/app/actions/service.actions', () => ({
  getServices: vi.fn().mockResolvedValue({ success: true, data: [] }),
  createService: vi.fn().mockResolvedValue({ success: true, data: {} }),
  updateServiceAction: vi.fn().mockResolvedValue({ success: true, data: {} }),
  deleteService: (...args: any[]) => deleteServiceMock(...args),
}))

const mockStore = (state: any) => {
  return vi.mocked(useStore).mockImplementation((selector: any) => selector(state))
}

describe('ServicesPage Component', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('prevents double submission when deleting service', async () => {
    const user = userEvent.setup()
    const removeServiceMock = vi.fn()

    mockStore({
      services: [{ id: '1', name: 'Service 1', description: 'Desc 1', unitPrice: 100, category: 'Cat 1' }],
      user: { role: 'admin' },
      viewFormat: { services: 'table' }, // Force view format that reveals the dropdown
      isDataLoaded: true,
      setServices: vi.fn(),
      addService: vi.fn(),
      removeService: removeServiceMock,
      updateService: vi.fn(),
      replaceService: vi.fn(),
      setViewFormat: vi.fn(),
    })

    render(<ServicesPage />)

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

    await waitFor(() => {
      expect(deleteServiceMock).toHaveBeenCalledTimes(1)
      expect(removeServiceMock).toHaveBeenCalledTimes(1)
    })
  })

  it('hides sensitive buttons for non-admin users (Visual RBAC)', async () => {
    const user = userEvent.setup()
    mockStore({
      services: [{ id: '1', name: 'Service 1', description: 'Desc 1', unitPrice: 100, category: 'Cat 1' }],
      user: { role: 'user' }, // Not admin
      viewFormat: { services: 'table' },
      isDataLoaded: true,
      setServices: vi.fn(),
      addService: vi.fn(),
      removeService: vi.fn(),
      updateService: vi.fn(),
      replaceService: vi.fn(),
      setViewFormat: vi.fn(),
    })

    render(<ServicesPage />)

    // Nouveau service button should not exist
    expect(screen.queryByText('Nouveau service')).not.toBeInTheDocument()

    // Dropdown should not have edit/delete for non-admin
    const dropdownTrigger = screen.getAllByTestId('dropdown-trigger')[0]
    await user.click(dropdownTrigger)

    expect(screen.queryByTestId('dropdown-item-delete')).not.toBeInTheDocument()
    expect(screen.queryByText('Modifier')).not.toBeInTheDocument()
  })

  it('renders 2000 services efficiently (Performance)', async () => {
    const services = Array.from({ length: 2000 }, (_, i) => ({
      id: `service-${i}`,
      name: `Service ${i}`,
      description: `Desc ${i}`,
      unitPrice: 100,
      category: 'Cat 1'
    }))

    mockStore({
      services,
      user: { role: 'admin' },
      viewFormat: { services: 'table' },
      isDataLoaded: true,
      setServices: vi.fn(),
      addService: vi.fn(),
      removeService: vi.fn(),
      updateService: vi.fn(),
      replaceService: vi.fn(),
      setViewFormat: vi.fn(),
    })

    const start = performance.now()
    render(<ServicesPage />)
    const end = performance.now()

    // The pagination should kick in and only render the first page
    // So the render time should be fast even with 2000 items in store
    expect(end - start).toBeLessThan(2500) // Render should take less than 2.5s even under heavy Windows load
    expect(screen.getByText('Service 0')).toBeInTheDocument()

    // Verify it only renders a page size of items
    const displayedItems = screen.getAllByTestId('dropdown-trigger')
    expect(displayedItems.length).toBeLessThan(2000)
  })

  it('filters by category dropdown and type pill and supports sorting without horizontal category pills', async () => {
    mockStore({
      services: [
        { id: '1', name: 'Extincteur CO2', description: 'Matériel', unitPrice: 50000, category: 'Sécurité & Incendie', trackStock: 1 },
        { id: '2', name: 'Audit sécurité', description: 'Prestation', unitPrice: 150000, category: 'Audit & Conseil', trackStock: 0 },
        { id: '3', name: 'Détecteur fumée', description: 'Prestation pose', unitPrice: 25000, category: 'Sécurité & Incendie', trackStock: 0 },
      ],
      user: { role: 'admin' },
      viewFormat: { services: 'table' },
      isDataLoaded: true,
      setServices: vi.fn(),
      addService: vi.fn(),
      removeService: vi.fn(),
      updateService: vi.fn(),
      replaceService: vi.fn(),
      setViewFormat: vi.fn(),
    })

    render(<ServicesPage />)

    // All 3 services visible initially
    expect(screen.getByText('Extincteur CO2')).toBeInTheDocument()
    expect(screen.getByText('Audit sécurité')).toBeInTheDocument()
    expect(screen.getByText('Détecteur fumée')).toBeInTheDocument()

    // Open category dropdown and select "Sécurité & Incendie (2)"
    const categoryTrigger = screen.getByLabelText('Filtrer par catégorie')
    fireEvent.pointerDown(categoryTrigger, { button: 0, ctrlKey: false, pointerType: 'mouse' })

    const securityOption = await screen.findByRole('option', { name: /Sécurité & Incendie \(2\)/i })
    fireEvent.click(securityOption)

    expect(screen.getByText('Extincteur CO2')).toBeInTheDocument()
    expect(screen.getByText('Détecteur fumée')).toBeInTheDocument()
    expect(screen.queryByText('Audit sécurité')).not.toBeInTheDocument()

    // Combine with "Articles en stock" nature select
    const natureTrigger = screen.getByLabelText('Filtrer par nature')
    fireEvent.pointerDown(natureTrigger, { button: 0, ctrlKey: false, pointerType: 'mouse' })
    const stockOption = await screen.findByRole('option', { name: /Articles en stock/i })
    fireEvent.click(stockOption)
    expect(screen.getByText('Extincteur CO2')).toBeInTheDocument()
    expect(screen.queryByText('Détecteur fumée')).not.toBeInTheDocument()

    // Reset filters and verify price sorting
    fireEvent.click(screen.getByRole('button', { name: /Réinitialiser/i }))
    expect(screen.getByText('Audit sécurité')).toBeInTheDocument()

    const sortTrigger = screen.getByLabelText('Trier les services')
    fireEvent.pointerDown(sortTrigger, { button: 0, ctrlKey: false, pointerType: 'mouse' })
    const priceOption = await screen.findByRole('option', { name: /Prix croissant/i })
    fireEvent.click(priceOption)

    const text = document.body.textContent || ''
    expect(text.indexOf('Détecteur fumée')).toBeLessThan(text.indexOf('Extincteur CO2'))
    expect(text.indexOf('Extincteur CO2')).toBeLessThan(text.indexOf('Audit sécurité'))
  }, 15000)
})
