/**
 * Instrumentation propre à Node.js — Mission 06 (ADR-0089), isolée par la mission 08 (M08-001).
 *
 * Importé UNIQUEMENT depuis `instrumentation.ts`, dans le bloc `process.env.NEXT_RUNTIME === 'nodejs'`,
 * pour que ce code (SQLite, fs, process.parentPort) ne soit jamais embarqué dans le bundle Edge.
 *
 *  1. Arrêt propre : Electron (utilityProcess) envoie `facturier:shutdown` ; le serveur fait un
 *     point de contrôle WAL, ferme SQLite puis se termine. Electron n'arrête de force qu'en
 *     dernier recours, après un délai borné.
 *  2. Sauvegarde quotidienne par le processus qui détient la connexion SQLite (API backup(),
 *     contrôle d'intégrité et de comptages), lancée en arrière-plan pour ne pas retarder le serveur.
 */
export function registerNode(): void {
  type ParentPort = { on: (event: 'message', listener: (e: { data?: unknown }) => void) => void };
  const parentPort = (process as unknown as { parentPort?: ParentPort }).parentPort;
  if (parentPort) {
    parentPort.on('message', (event) => {
      const data = event?.data as { type?: string } | undefined;
      if (data?.type !== 'facturier:shutdown') return;
      const g = globalThis as unknown as { db?: { open?: boolean; pragma: (sql: string) => unknown; close: () => void } };
      try {
        if (g.db?.open) {
          g.db.pragma('wal_checkpoint(TRUNCATE)');
          g.db.close();
        }
      } catch (err) {
        console.error('[shutdown] Fermeture SQLite incomplète :', err);
      }
      process.exit(0);
    });
  }

  const timer = setTimeout(() => {
    import('./lib/backup')
      .then((m) => m.runDailyBackupIfNeeded())
      .then((r) => {
        if (r.status === 'created') console.log(`[backup] Sauvegarde quotidienne vérifiée : ${r.path}`);
        else if (r.status === 'failed') console.error(`[backup] ÉCHEC de la sauvegarde quotidienne : ${r.error}`);
      })
      .catch((err) => console.error('[backup] Sauvegarde quotidienne impossible :', err));
  }, 5_000);
  timer.unref?.();
}
