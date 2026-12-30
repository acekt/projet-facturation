// @vitest-environment jsdom
/** Refonte visuelle (ADR-0109) : comptes, droits affichés, journal, alertes, état des données et comptes retenus à la connexion. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Client, Invoice, Quote } from '@/lib/store'
import { forgetAccount, readRememberedAccounts, readRememberedUsername, rememberAccount } from '@/lib/auth/remembered-accounts'
import { registerGlobalCommandNavigator } from '@/lib/command-navigation'
import { Permissions } from '@/lib/permissions'
import { activityLook } from '@/lib/utils/activity-look'
import { alertDetail, alertLook, type ActiveNotificationItem } from '@/lib/utils/active-notifications'
import { auditCacheKey, matchesAuditAction } from '@/lib/utils/audit-view'
import { formatAuditMoneyAndPhrases } from '@/lib/utils/auditFormatter'
import { describeDataStatus, type CloudState } from '@/lib/utils/data-status'
import { startDocumentFor } from '@/lib/utils/document-prefill'
import { openMailTo, openWebPage } from '@/lib/utils/external-link'
import { backupLabel, describeProtection, formatBackupSize, formatIdleDelay, protectionHeadline, type BackupItem } from '@/lib/utils/protection'
import { ROLE_RIGHTS, roleLabel } from '@/lib/utils/role-rights'
import { buildSampleInvoice } from '@/lib/utils/sample-document'
import { buildUserActivity, isUserActive, usersHeadline } from '@/lib/utils/user-activity'

const plain = (text: string) => text.replace(/[\u202f\u00a0]/g, ' ')
const cloud = (over: Partial<CloudState> = {}): CloudState => ({ enabled: true, connected: true, lastSyncAt: '2026-12-30T07:00:00.000Z', lastError: null, lastErrorAt: null, failures: 0, ...over })

describe('Comptes utilisateurs', () => {
  it('un compte supprimé ou désactivé n’est jamais « actif », quelle que soit la forme reçue', () => {
    const active = (user: Record<string, unknown>) => isUserActive({ role: 'user', ...user } as never)
    expect([active({ is_active: 1 }), active({ isActive: true }), active({ isActive: 'ACTIF' })]).toEqual([true, true, true])
    expect([active({ is_active: 0 }), active({ isActive: 0, is_active: 1 }), active({ is_active: 1, deletedAt: '2026-01-01' }), active({})]).toEqual([false, false, false, false])
  })
  it('compte les documents créés dans l’année par leur auteur', () => {
    const doc = (created_by: string | null, date: string, deletedAt?: string) => ({ created_by, date, deletedAt })
    const activity = buildUserActivity([doc('a', '2026-01-02'), doc('a', '2025-12-31'), doc('a', '2026-03-01', '2026-03-02'), doc(null, '2026-03-01')] as unknown as Invoice[], [doc('a', '2026-05-01'), doc('b', '2026-05-01')] as unknown as Quote[], '2026')
    expect(Object.fromEntries(activity)).toEqual({ a: { invoices: 1, quotes: 1 }, b: { invoices: 0, quotes: 1 } })
  })
  it('annonce qui a accès', () => {
    expect(usersHeadline({ active: 3, admins: 1, inactive: 1 })).toBe('Trois personnes ont accès à Facturier, dont un administrateur. Un compte est désactivé.')
    expect(usersHeadline({ active: 1, admins: 1, inactive: 0 })).toBe('Une seule personne a accès à Facturier.')
  })
  it('la table des droits affichée vient des vrais droits', () => {
    const allowed = (role: 'user' | 'admin') => ROLE_RIGHTS.filter((right) => right.allows(role)).map((right) => right.label)
    expect(allowed('admin')).toHaveLength(ROLE_RIGHTS.length)
    expect(allowed('user')).toEqual(['Créer devis et factures, encaisser', 'Clients, stock et livre des comptes', ...(Permissions.useCopilot('user') ? ['Copilot'] : [])])
    expect([roleLabel('user'), roleLabel('admin')]).toEqual(['Opérateur', 'Administrateur'])
  })
})

describe('Journal d’audit', () => {
  it('une suppression ou un accès refusé se voit en rouge, sans changer d’objet', () => {
    expect(activityLook('invoice', 'INVOICE_CREATE').tone).toBe('royal')
    expect(activityLook('invoice', 'INVOICE_CANCEL')).toEqual({ icon: activityLook('invoice', '').icon, tone: 'corail' })
    expect(activityLook('auth', 'LOGIN_FAILED').tone).toBe('corail')
    expect(activityLook('auth', 'LOGIN_SUCCESS').tone).toBe('neutre')
    expect(activityLook(null, null).tone).toBe('neutre')
  })
  it('la clé de cache dépend du nombre de lignes affichées', () => {
    expect(auditCacheKey({ page: 1 })).toBe(auditCacheKey({ page: 1, search: '  ', action: 'ALL', entity: 'ALL', order: 'desc' }))
    expect(auditCacheKey({ page: 1, size: 12 })).not.toBe(auditCacheKey({ page: 1, size: 9 }))
  })
  it('chaque filtre retrouve les codes de sa famille', () => {
    expect(['LOGIN_SUCCESS', 'USER_LOGOUT', 'SUSPICIOUS_BRUTE_FORCE', 'INVOICE_CREATE'].map((code) => matchesAuditAction(code, 'LOGIN'))).toEqual([true, true, true, false])
    expect(matchesAuditAction('QUOTE_CONVERT', 'UPDATE')).toBe(true)
  })
  it('écrit le rôle, les montants et la ponctuation en français', () => {
    expect(plain(formatAuditMoneyAndPhrases('Utilisateur créé: Koffi (user)'))).toBe('Utilisateur créé : Koffi (opérateur)')
    expect(plain(formatAuditMoneyAndPhrases('Création écriture OUT de 1072620 XAF à 08:12'))).toBe('Dépense enregistrée : 1 072 620 FCFA à 08:12')
  })
})

describe('Alertes', () => {
  const alert: ActiveNotificationItem = { id: 'n', category: 'overdue', name: 'Alpha', code: 'FAC-125/ADS/2026', detail: 'Échéance le 18/12/2026, en retard de 12 jours', brief: 'en retard de 12 jours', targetPage: 'invoices', targetSearch: '', targetFilter: 'overdue' }
  it('la bulle dit la même chose que la page, en plus court', () => {
    expect(alertDetail(alert)).toBe('FAC-125/ADS/2026, échéance le 18/12/2026, en retard de 12 jours')
    expect(alertDetail(alert, true)).toBe('FAC-125/ADS/2026, en retard de 12 jours')
    expect(alertDetail({ ...alert, code: undefined, brief: undefined }, true)).toBe(alert.detail)
  })
  it('une rupture est plus grave qu’un stock faible', () => {
    const stock = (subType?: 'out_of_stock' | 'low_stock') => alertLook({ ...alert, category: 'stock', subType }).tone
    expect([stock('out_of_stock'), stock('low_stock'), stock()]).toEqual(['corail', 'ambre', 'ambre'])
  })
})

describe('État des données', () => {
  it('n’affirme « À jour » que lorsque tout est parti', () => {
    const label = (over: Partial<CloudState>) => describeDataStatus(cloud(over)).label
    expect([label({}), label({ lastError: 'Réseau coupé' }), label({ failures: 2 }), label({ connected: false }), label({ lastSyncAt: null }), label({ enabled: false }), describeDataStatus(null).label]).toEqual(['À jour', 'À vérifier', 'À vérifier', 'Cloud fermé', 'En attente', 'Sur ce poste', 'Données'])
    expect(describeDataStatus(cloud({ lastError: 'Réseau coupé' })).hint).toBe('Réseau coupé')
  })

  const now = new Date('2026-12-30T09:30:00.000Z')
  const backup = (createdAt: string): BackupItem => ({ filename: 'a.sqlite', sizeBytes: 2_621_440, createdAt, label: 'daily' })
  it('la protection des données ne montre que ce qui a été vérifié', () => {
    const states = (facts: Partial<Parameters<typeof describeProtection>[0]>) => Object.fromEntries(describeProtection({ sessionTimeout: 15, ...facts }, now).map((point) => [point.id, point.state]))
    expect(states({})).toEqual({ session: 'ok' })
    expect(states({ lastBackup: null, cloud: cloud({ enabled: false }), sessionTimeout: 0, activeAccounts: 2 })).toEqual({ backup: 'warn', cloud: 'info', session: 'warn', access: 'ok' })
    expect(states({ lastBackup: backup('2026-12-27T07:00:00.000Z') }).backup).toBe('ok')
    expect(states({ lastBackup: backup('2026-12-26T07:00:00.000Z') }).backup).toBe('warn')
    expect(states({ cloud: cloud({ connected: false }) }).cloud).toBe('warn')
  })
  it('le titre compte les points à vérifier', () => {
    const good = protectionHeadline(describeProtection({ lastBackup: backup('2026-12-30T07:12:00.000Z'), sessionTimeout: 15 }, now), now)
    expect(good).toMatchObject({ title: 'Vos données sont protégées', warnings: 0 })
    expect(protectionHeadline(describeProtection({ lastBackup: null, sessionTimeout: 0 }, now), now)).toMatchObject({ title: 'Deux points à vérifier', warnings: 2 })
  })
  it('écrit tailles, durées et origines d’une sauvegarde', () => {
    expect([formatBackupSize(2_621_440), formatBackupSize(100), formatIdleDelay(15), formatIdleDelay(60), formatIdleDelay(90), formatIdleDelay(240)]).toEqual(['2,5 Mo', '1 Ko', '15 minutes', '1 heure', '90 minutes', '4 heures'])
    expect([backupLabel('avant-mise-a-jour'), backupLabel('2024')]).toEqual(['Avant une mise à jour', 'Ancienne sauvegarde'])
  })
})

describe('Facture d’exemple', () => {
  it('suit les taxes et le délai choisis, avec les mêmes calculs qu’une vraie facture', () => {
    const settings = { tpsRate: 9.5, cssRate: 1, tvaRate: 18, mentionsLegales: 'Paiement à 30 jours' } as never
    const sample = buildSampleInvoice(settings, 'FAC-001/ADS/2026', '2026-12-30')
    expect(sample.items.reduce((sum, item) => sum + item.total, 0)).toBe(555_000)
    expect(sample.subtotal).toBe(555_000)
    expect(sample.number).toBe('FAC-001/ADS/2026')
    expect(sample.dueDate).toBe('2027-01-29')
    expect(sample.status).toBe('UNPAID')
  })
})

describe('Sortir de l’application', () => {
  it('dans l’application installée, tout passe par le processus principal', async () => {
    const openExternal = vi.fn().mockResolvedValue(true)
    vi.stubGlobal('electron', { openExternal })
    await openMailTo(' contact@example.invalid ')
    await openWebPage('https://creativecommons.org/licenses/by-sa/4.0/')
    expect(openExternal.mock.calls).toEqual([['mailto:contact@example.invalid'], ['https://creativecommons.org/licenses/by-sa/4.0/']])
    vi.unstubAllGlobals()
  })
  it('« Facturer ce client » ouvre l’éditeur avec ce client déjà choisi', () => {
    const opened: string[] = []
    registerGlobalCommandNavigator((page) => opened.push(page))
    startDocumentFor({ id: 'c1', name: 'Alpha', email: 'a@example.invalid' } as Client, 'invoice')
    const prefill = (window as unknown as Record<string, { kind: string; selectedClient: { id: string }; items: unknown[] }>).__facturierCopilotInvoicePrefill
    expect(prefill).toMatchObject({ kind: 'invoice', selectedClient: { id: 'c1', name: 'Alpha' }, items: [] })
    expect(opened).toEqual(['new-invoice'])
  })
})

describe('Comptes retenus à la connexion', () => {
  beforeEach(() => localStorage.clear())
  const account = (identifier: string, name = identifier) => ({ identifier, name, role: 'user' as const })

  it('garde les cinq derniers, le plus récent en premier, sans doublon', () => {
    for (const id of ['a', 'b', 'c', 'd', 'e', 'f']) rememberAccount(account(id))
    expect(readRememberedAccounts().map((a) => a.identifier)).toEqual(['f', 'e', 'd', 'c', 'b'])
    rememberAccount(account('C', 'Nouveau nom'))
    expect(readRememberedAccounts().map((a) => a.identifier)).toEqual(['C', 'f', 'e', 'd', 'b'])
    expect(readRememberedUsername()).toBe('C')
  })
  it('oublie un compte sans toucher aux autres', () => {
    rememberAccount(account('a'))
    rememberAccount(account('b'))
    expect(forgetAccount('B').map((a) => a.identifier)).toEqual(['a'])
    expect(readRememberedUsername()).toBe('')
    expect(forgetAccount('a')).toEqual([])
    expect(readRememberedAccounts()).toEqual([])
  })
  it('n’enregistre ni mot de passe ni contenu abîmé', () => {
    rememberAccount(account('a', 'Awa'))
    expect(Object.values({ ...localStorage }).join(' ')).not.toMatch(/password|mot de passe/i)
    localStorage.setItem('facturier_remembered_accounts', '{abîmé')
    expect(readRememberedAccounts()).toEqual([])
    localStorage.setItem('facturier_remembered_accounts', JSON.stringify([{ name: 'sans identifiant' }, account('ok')]))
    expect(readRememberedAccounts().map((a) => a.identifier)).toEqual(['ok'])
  })
})
