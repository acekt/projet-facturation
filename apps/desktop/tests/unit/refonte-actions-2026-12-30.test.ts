// @vitest-environment node
/** Refonte visuelle (ADR-0109) : nouvelles lectures serveur et passages par le processus principal d'Electron. */
import fs from 'node:fs'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import Database from 'better-sqlite3'
import db from '@/lib/db'
import { logAudit } from '@/lib/api/audit'
import * as authApi from '@/lib/api/auth'
import { migrateLegacyDatabase } from '@/lib/db/migrateLegacy'
import { createBackupBeforeUpdateAction, createManualBackupAction } from '@/app/actions/restore.actions'
import { getNextDocumentNumbers } from '@/app/actions/settings.actions'
import { getRecentStockMovements } from '@/app/actions/stock.actions'

vi.mock('@/lib/api/auth', () => ({ getSession: vi.fn() }))

const TENANT = 'tenant-refonte-1230'
const OTHER = 'tenant-voisin-1230'
const signedInAs = (role: string | null) =>
  vi.mocked(authApi.getSession).mockResolvedValue((role ? { userId: `u-${role}`, name: `Compte ${role}`, role, tenantId: TENANT } : null) as never)

beforeEach(() => {
  for (const table of ['stock_movements', 'services', 'audit_logs', 'sequences', 'users']) db.prepare(`DELETE FROM ${table}`).run()
  db.prepare(`INSERT OR REPLACE INTO settings (id, companyName, tvaRate, tpsRate, cssRate, invoicePrefix, quotePrefix, companyCode, tenant_id) VALUES (1, 'Société fictive', 18, 9.5, 1, 'FAC', 'DEV', 'TST', ?)`).run(TENANT)
  for (const role of ['admin', 'user']) db.prepare(`INSERT INTO users (id, username, password, name, email, role, is_active, tenant_id) VALUES (?, ?, 'hash', ?, ?, ?, 1, ?)`).run(`u-${role}`, `${role}_1230`, `Compte ${role}`, `${role}@1230.test`, role, TENANT)
  signedInAs('admin')
})

describe('Derniers mouvements de stock', () => {
  const movement = (id: string, serviceId: string, tenant: string, createdAt: string) =>
    db.prepare(`INSERT INTO stock_movements (id, serviceId, type, quantity, previousStock, newStock, tenant_id, created_by, createdAt) VALUES (?, ?, 'INVENTORY_IN', 1, 9, 10, ?, 'u-user', ?)`).run(id, serviceId, tenant, createdAt)

  beforeEach(() => {
    const service = db.prepare(`INSERT INTO services (id, name, unitPrice, trackStock, stockQuantity, minStockAlert, tenant_id) VALUES (?, ?, 1000, 1, 10, 2, ?)`)
    service.run('s1', 'Extincteur', TENANT)
    service.run('s2', 'Article du voisin', OTHER)
    // Les deux formats de date présents en base : ISO et SQLite.
    movement('m1', 's1', TENANT, '2026-12-01T08:00:00.000Z')
    movement('m2', 's1', TENANT, '2026-12-03 08:00:00')
    movement('m3', 's1', TENANT, '2026-12-02T08:00:00.000Z')
    movement('voisin', 's2', OTHER, '2026-12-04T08:00:00.000Z')
  })

  it('les plus récents d’abord, avec l’article et l’auteur, sans ceux d’une autre entreprise', async () => {
    const res = await getRecentStockMovements()
    const rows = (res as { data: Array<Record<string, unknown>> }).data
    expect(rows.map((row) => row.id)).toEqual(['m2', 'm3', 'm1'])
    expect(rows[0]).toMatchObject({ serviceName: 'Extincteur', createdByName: 'Compte user' })
  })
  it('respecte la limite demandée, même absurde', async () => {
    const count = async (limit: number) => ((await getRecentStockMovements(limit)) as { data: unknown[] }).data.length
    expect([await count(1), await count(-5), await count(Number.NaN), await count(9999)]).toEqual([1, 1, 3, 3])
  })
  it('ouvert à l’opérateur, fermé sans session ou sans rôle connu', async () => {
    signedInAs('user')
    expect((await getRecentStockMovements()).success).toBe(true)
    signedInAs(null)
    expect((await getRecentStockMovements()).success).toBe(false)
    signedInAs('inconnu')
    expect((await getRecentStockMovements()).success).toBe(false)
  })
})

describe('Connexion refusée avec un identifiant inconnu', () => {
  const refuse = () => {
    logAudit('LOGIN_FAILED', 'user', null, "Tentative de connexion échouée pour l'utilisateur personne", null, 'personne')
    return db.prepare("SELECT tenant_id FROM audit_logs WHERE action = 'LOGIN_FAILED'").all() as Array<{ tenant_id: string | null }>
  }
  it('revient à l’organisation du poste : l’administrateur la voit dans son journal', () => {
    expect(refuse()).toEqual([{ tenant_id: TENANT }])
  })
  it('reste sans organisation quand le poste en connaît plusieurs : on ne devine pas', () => {
    db.prepare(`INSERT INTO users (id, username, password, name, email, role, is_active, tenant_id) VALUES ('u-voisin', 'voisin_1230', 'hash', 'Voisin', 'voisin@1230.test', 'admin', 1, ?)`).run(OTHER)
    expect(refuse()).toEqual([{ tenant_id: null }])
  })
})

describe('Reprise d’une ancienne base', () => {
  it('la copie de sécurité contient aussi les écritures restées dans le journal SQLite (WAL)', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'facturier-reprise-'))
    const file = path.join(dir, 'ancienne.sqlite')
    const legacy = new Database(file)
    try {
      legacy.pragma('journal_mode = WAL')
      legacy.pragma('wal_autocheckpoint = 0')
      legacy.exec("CREATE TABLE clients (id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL); INSERT INTO clients VALUES ('1', 'Client ancien', 'ancien@exemple.invalid');")
      const report = migrateLegacyDatabase(legacy, file)
      expect(report.backupCreated).toBe(true)
      const copy = new Database(report.backupPath!, { readonly: true })
      expect(copy.prepare('SELECT id, name FROM clients').all()).toEqual([{ id: '1', name: 'Client ancien' }])
      copy.close()
    } finally {
      legacy.close()
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe('Prochains numéros', () => {
  it('sont annoncés sans être consommés', async () => {
    const first = await getNextDocumentNumbers()
    expect(first.success, first.error).toBe(true)
    expect(first.data!.invoice).toMatch(/^FAC-\d+\/TST\/\d{4}$/)
    expect(first.data!.quote).toMatch(/^DEV-/)
    expect(first.data!.creditNote).toMatch(/^AVR-/)
    expect((await getNextDocumentNumbers()).data).toEqual(first.data)
    expect((db.prepare('SELECT COUNT(*) AS n FROM sequences').get() as { n: number }).n).toBe(0)
  })
})

describe('Sauvegarde avant une mise à jour', () => {
  let userData = ''
  const before = process.env.ELECTRON_USERDATA_PATH
  beforeAll(() => {
    userData = fs.mkdtempSync(path.join(os.tmpdir(), 'facturier-refonte-'))
    process.env.ELECTRON_USERDATA_PATH = userData
  })
  afterAll(() => {
    if (before === undefined) delete process.env.ELECTRON_USERDATA_PATH
    else process.env.ELECTRON_USERDATA_PATH = before
    fs.rmSync(userData, { recursive: true, force: true })
  })

  it('un opérateur peut la déclencher en installant la mise à jour, et elle est journalisée', async () => {
    signedInAs('user')
    const res = await createBackupBeforeUpdateAction()
    expect(res.success, res.error).toBe(true)
    expect(res.data!.filename).toMatch(/^backup_avant-mise-a-jour_.*\.sqlite$/)
    expect(fs.existsSync(path.join(userData, 'backups', res.data!.filename))).toBe(true)
    expect(db.prepare("SELECT details FROM audit_logs WHERE action = 'BACKUP'").get()).toMatchObject({ details: expect.stringContaining('Sauvegarde avant mise à jour') })
  })
  it('sans session, rien n’est écrit ; la sauvegarde à la main reste réservée à l’administrateur', async () => {
    const count = () => fs.readdirSync(path.join(userData, 'backups')).length
    const files = count()
    signedInAs(null)
    expect((await createBackupBeforeUpdateAction()).success).toBe(false)
    signedInAs('user')
    expect((await createManualBackupAction()).success).toBe(false)
    expect(count()).toBe(files)
  })
})

describe('Processus principal', () => {
  const require = createRequire(import.meta.url)
  const loader = require('module') as { _load: (request: string, ...rest: unknown[]) => unknown }
  const realLoad = loader._load
  const handlers = new Map<string, (event: unknown, ...args: unknown[]) => unknown>()
  const openExternal = vi.fn(async () => undefined)
  const setWindowControls = vi.fn(() => true)
  const local = { senderFrame: { origin: 'http://127.0.0.1:3000', parent: null } }
  const foreign = { senderFrame: { origin: 'https://exemple.invalid', parent: null } }

  beforeAll(() => {
    const electron = { app: {}, ipcMain: { handle: (name: string, handler: never) => handlers.set(name, handler) }, BrowserWindow: {}, dialog: {}, shell: { openExternal }, clipboard: {} }
    loader._load = (request, ...rest) => (request === 'electron' ? electron : realLoad.call(loader, request, ...rest))
    const { registerAllIpcHandlers } = require('../../main/ipc.js') as { registerAllIpcHandlers: (options: object) => void }
    registerAllIpcHandlers({ userDataPath: os.tmpdir(), getMainWindow: () => null, setWindowControls, logToFile: () => undefined })
  })
  afterAll(() => {
    loader._load = realLoad
  })

  const open = (url: unknown, event: unknown = local) => Promise.resolve().then(() => handlers.get('app:open-external')!(event, url))

  it('n’ouvre que la messagerie, WhatsApp et les sources des photos', async () => {
    for (const url of ['mailto:contact@example.invalid', 'https://wa.me/24177000000', 'https://commons.wikimedia.org/wiki/File:Libreville_by_night.jpg', 'https://creativecommons.org/licenses/by-sa/4.0/']) await expect(open(url)).resolves.toEqual({ success: true })
    expect(openExternal).toHaveBeenCalledTimes(4)
    for (const url of ['https://exemple.invalid/', 'https://commons.wikimedia.org.exemple.invalid/', 'http://wa.me/1', 'file:///C:/Windows', 'javascript:alert(1)', 42]) await expect(open(url)).rejects.toThrow()
    await expect(open('mailto:contact@example.invalid', foreign)).rejects.toThrow(/Expéditeur/)
    expect(openExternal).toHaveBeenCalledTimes(4)
  })
  it('accorde les boutons de la fenêtre à la demande de la page seulement', () => {
    const tone = handlers.get('app:set-window-controls')!
    expect(tone(local, 'light')).toEqual({ success: true })
    expect(setWindowControls).toHaveBeenCalledWith('light')
    expect(() => tone(foreign, 'dark')).toThrow(/Expéditeur/)
    expect(setWindowControls).toHaveBeenCalledTimes(1)
  })
})
