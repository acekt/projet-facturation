#!/usr/bin/env node
/**
 * OUTIL D'AUDIT — Mission 05. Ne fait pas partie de l'application.
 *
 * Construit le graphe des imports statiques (et dynamiques `import()`) de apps/desktop
 * (app, components, lib, hooks) avec l'analyseur TypeScript, résout les alias `@/`,
 * `@workspace/*` et les chemins relatifs, puis détecte les composantes fortement
 * connexes (algorithme de Tarjan) = cycles d'import. Lecture seule.
 *
 * Usage : node docs/audits/performance/scripts/import-cycles.mjs [--dynamic]
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const repo = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '../../../..');
const ts = require(path.join(repo, 'node_modules/typescript'));
const desktop = path.join(repo, 'apps/desktop');
const includeDynamic = process.argv.includes('--dynamic');
const ROOTS = ['app', 'components', 'lib', 'hooks'].map((d) => path.join(desktop, d));
const EXT = ['.ts', '.tsx', '.js', '.mjs'];

const files = [];
const walk = (d) => {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) { if (e.name !== 'node_modules') walk(p); }
    else if (EXT.includes(path.extname(p)) && !p.endsWith('.d.ts')) files.push(path.normalize(p));
  }
};
ROOTS.filter((r) => fs.existsSync(r)).forEach(walk);
const fileSet = new Set(files);

function resolveSpec(from, spec) {
  let base;
  if (spec.startsWith('@/')) base = path.join(desktop, spec.slice(2));
  else if (spec.startsWith('.')) base = path.resolve(path.dirname(from), spec);
  else return null; // paquet externe
  for (const c of [base, ...EXT.map((e) => base + e), ...EXT.map((e) => path.join(base, 'index' + e))]) {
    const n = path.normalize(c);
    if (fileSet.has(n)) return n;
  }
  return null;
}

const graph = new Map();
let edges = 0;
for (const f of files) {
  const info = ts.preProcessFile(fs.readFileSync(f, 'utf8'), true, includeDynamic);
  const deps = new Set();
  for (const imp of info.importedFiles) {
    const r = resolveSpec(f, imp.fileName);
    if (r && r !== f) deps.add(r);
  }
  graph.set(f, deps);
  edges += deps.size;
}

// Tarjan (itératif pour éviter les débordements de pile)
let index = 0;
const idx = new Map(), low = new Map(), onStack = new Set(), stack = [], sccs = [];
for (const v of graph.keys()) {
  if (idx.has(v)) continue;
  const work = [[v, [...graph.get(v)], 0]];
  idx.set(v, index); low.set(v, index); index++; stack.push(v); onStack.add(v);
  while (work.length) {
    const frame = work[work.length - 1];
    const [node, succ] = frame;
    if (frame[2] < succ.length) {
      const w = succ[frame[2]++];
      if (!idx.has(w)) {
        idx.set(w, index); low.set(w, index); index++; stack.push(w); onStack.add(w);
        work.push([w, [...(graph.get(w) || [])], 0]);
      } else if (onStack.has(w)) low.set(node, Math.min(low.get(node), idx.get(w)));
    } else {
      work.pop();
      if (work.length) { const parent = work[work.length - 1][0]; low.set(parent, Math.min(low.get(parent), low.get(node))); }
      if (low.get(node) === idx.get(node)) {
        const comp = [];
        let w;
        do { w = stack.pop(); onStack.delete(w); comp.push(w); } while (w !== node);
        if (comp.length > 1) sccs.push(comp);
      }
    }
  }
}

const rel = (p) => path.relative(desktop, p).replace(/\\/g, '/');
const fanIn = new Map();
for (const deps of graph.values()) for (const d of deps) fanIn.set(d, (fanIn.get(d) || 0) + 1);
console.log(`Fichiers: ${files.length} | arêtes d'import internes: ${edges} | imports dynamiques inclus: ${includeDynamic}`);
console.log(`Cycles (composantes fortement connexes > 1 fichier): ${sccs.length}`);
sccs.sort((a, b) => b.length - a.length).forEach((c, i) => console.log(`  #${i + 1} (${c.length} fichiers): ${c.map(rel).sort().join(' | ')}`));
console.log('Modules les plus importés (fan-in):');
[...fanIn.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).forEach(([f, n]) => console.log(`  ${String(n).padStart(4)} ← ${rel(f)}`));
