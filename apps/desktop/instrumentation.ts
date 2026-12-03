/**
 * Instrumentation Next.js — Mission 06 (ADR-0089), corrigée par la mission 08 (anomalie M08-001).
 * `register` est appelée UNE fois au démarrage de chaque instance du serveur (dev et standalone),
 * et Next.js compile ce fichier pour CHAQUE environnement : Node.js et Edge.
 *
 * Le code propre à Node.js (arrêt propre, sauvegarde quotidienne) vit dans `instrumentation-node.ts`.
 * Il n'est importé QUE dans le bloc `process.env.NEXT_RUNTIME === 'nodejs'` : Next remplace cette
 * variable à la compilation, ce qui retire l'import du bundle Edge.
 *
 * Ne pas revenir à un retour anticipé (`if (NEXT_RUNTIME !== 'nodejs') return;` suivi d'un import) :
 * webpack embarquait alors `lib/backup` → `lib/db` → `fs` dans le bundle Edge, et toutes les pages
 * répondaient 500 sous `next dev` (« Module not found: Can't resolve 'fs' »).
 * Référence : node_modules/next/dist/docs/01-app/02-guides/instrumentation.md, « Importing runtime-specific code ».
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    if (process.env.NEXT_BUILD || process.env.NEXT_PHASE === 'phase-production-build' || process.env.VITEST) return;
    const { registerNode } = await import('./instrumentation-node');
    registerNode();
  }
}
