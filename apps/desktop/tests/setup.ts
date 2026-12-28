import { vi } from 'vitest'

// Mock next/navigation
vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    prefetch: vi.fn(),
  }),
  usePathname: () => '/',
}))

// Mock matchMedia (absent quand un fichier de calcul demande l'environnement « node », bien plus rapide que jsdom)
if (typeof window !== 'undefined') {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation(query => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  })
}

// Mock @/lib/db to route repository and service queries to the test database
vi.mock('@/lib/db', async () => {
  const { getTestDatabase } = await import('./helpers/db')
  const testDb = getTestDatabase()
  // Comme le vrai lib/db.ts (AUTH-01, lot L2, ADR-0099) : getSession relit l'utilisateur dans la base de test.
  const { registerSessionUserResolver } = await import('@/lib/api/session-user')
  registerSessionUserResolver((userId: string) => {
    try {
      return testDb
        .prepare('SELECT role, tenant_id, is_active, deletedAt FROM users WHERE id = ?')
        .get(userId) as { role?: string | null; tenant_id?: string | null; is_active?: number | null; deletedAt?: string | null } | undefined
    } catch {
      return undefined
    }
  })
  return {
    default: testDb,
    prepareCached: (sql: string) => testDb.prepare(sql),
  }
})

// Set dummy Supabase env variables for test environment
process.env.NEXT_PUBLIC_SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://test-tenant.supabase.co'
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'test-anon-key'


