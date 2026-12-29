/**
 * Contrôle du serveur autonome avant l'empaquetage (dernière étape de `build:electron`).
 *
 * L'installateur est public : celui de septembre 2026 embarquait des bases SQLite du poste de développement
 * (dossier data/ suivi par le traçage de Next). La construction s'arrête si une base ou un fichier .env s'y trouve,
 * ou si un fichier indispensable au démarrage manque.
 *
 * REQUIRE_CLOUD_CONFIG=1 (workflow de publication) : l'adresse Supabase est figée dans le code à la construction.
 * Sans elle, l'application installée ne pourrait ni se rattacher à une entreprise ni se synchroniser.
 */
const fs = require('fs');
const path = require('path');

const FORBIDDEN = [/\.(sqlite|sqlite3|db)(-wal|-shm|-journal)?$/i, /^\.env(\..+)?$/i, /^secrets\.json$/i];
const REQUIRED = [
  ['server.js', 'apps/desktop/server.js'],
  ['node_modules/next/package.json'],
  ['node_modules/better-sqlite3/build/Release/better_sqlite3.node'],
  ['.next/BUILD_ID', 'apps/desktop/.next/BUILD_ID'],
];

/** @returns {string[]} anomalies trouvées (vide = conforme) */
function inspectStandalone(dir) {
  if (!fs.existsSync(dir)) return [`dossier absent : ${dir}`];
  const problems = [];
  const walk = (current) => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (FORBIDDEN.some((re) => re.test(entry.name))) {
        problems.push(`fichier interdit dans l'installateur : ${path.relative(dir, full)}`);
      }
    }
  };
  walk(dir);
  for (const alternatives of REQUIRED) {
    if (!alternatives.some((p) => fs.existsSync(path.join(dir, p)))) {
      problems.push(`fichier indispensable absent : ${alternatives.join(' ou ')}`);
    }
  }
  return problems;
}

/** @returns {string[]} anomalies de configuration cloud (vide = conforme) */
function inspectCloudConfig(env) {
  const problems = [];
  const url = env.NEXT_PUBLIC_SUPABASE_URL || '';
  if (!/^https:\/\/[^/\s]+/.test(url) || url.includes('votre-projet')) {
    problems.push('NEXT_PUBLIC_SUPABASE_URL absente ou invalide (adresse https attendue)');
  }
  if ((env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').length < 20) {
    problems.push('NEXT_PUBLIC_SUPABASE_ANON_KEY absente ou invalide');
  }
  return problems;
}

module.exports = { inspectStandalone, inspectCloudConfig };

if (require.main === module) {
  const problems = inspectStandalone(path.resolve(__dirname, '..', '.next', 'standalone'));
  if (process.env.REQUIRE_CLOUD_CONFIG === '1') problems.push(...inspectCloudConfig(process.env));
  if (problems.length > 0) {
    console.error(`[verify-standalone] ${problems.length} anomalie(s), empaquetage refusé :`);
    for (const p of problems) console.error(`  - ${p}`);
    process.exit(1);
  }
  console.log('[verify-standalone] Serveur autonome conforme : aucune base ni fichier .env, fichiers indispensables présents.');
}
