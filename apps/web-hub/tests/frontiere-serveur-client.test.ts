import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Une constante prise dans un module « use client » par du code serveur n'y vaut qu'une référence, sans aucune erreur : la
 * cloche annonçait neuf alertes et n'en montrait aucune (ADR-0109). Ni les types, ni la compilation, ni un test d'écran ne
 * le voient ; celui-ci lit les imports.
 */
const SRC = path.resolve(import.meta.dirname, "../src");
const UI = path.resolve(import.meta.dirname, "../../../packages/ui/src");
const SERVER_ENTRY = /^(page|layout|loading|template|not-found|unauthorized|forbidden|route|icon)\.tsx?$/;

const read = (file: string) => fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n");
/** La directive est la première instruction : seuls des commentaires la précèdent. */
const directive = (code: string) => /^(?:\s|\/\*[\s\S]*?\*\/|\/\/[^\n]*\n)*["'](use client|use server)["']/.exec(code)?.[1];

function files(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? files(full) : /\.tsx?$/.test(entry.name) ? [full] : [];
  });
}

function resolve(from: string, spec: string): string | null {
  const base = spec.startsWith("@/") ? path.join(SRC, spec.slice(2)) : spec.startsWith("@workspace/ui/") ? path.join(UI, spec.slice(14)) : spec.startsWith(".") ? path.resolve(path.dirname(from), spec) : null;
  return base && ([`${base}.ts`, `${base}.tsx`, path.join(base, "index.ts")].find((file) => fs.existsSync(file)) ?? null);
}

/** Modules et noms importés, sans les types. */
const importsOf = (code: string) =>
  [...code.matchAll(/^import\s+(?!type\b)([^"';]+?)\s+from\s+["']([^"']+)["']/gm)].map(([, clause, spec]) => ({
    spec,
    names: (/\{([\s\S]*)\}/.exec(clause)?.[1] ?? "").split(",").map((name) => name.trim()).filter((name) => name && !name.startsWith("type ")).map((name) => name.split(/\s+as\s+/)[0]),
  }));

/** Un composant se passe d'un côté à l'autre ; une valeur ou une fonction ordinaire, non. */
const isValue = (code: string, name: string) => !/^[A-Z][a-z]/.test(name) || new RegExp(`export const ${name}\\b[^=]*=\\s*(?![({]|async|function|React\\.|forwardRef|memo)`).test(code);

function valuesTakenFromClient(): string[] {
  const queue = files(path.join(SRC, "app")).filter((file) => directive(read(file)) === "use server" || (SERVER_ENTRY.test(path.basename(file)) && !directive(read(file))));
  const seen = new Set<string>();
  const found: string[] = [];
  while (queue.length > 0) {
    const file = queue.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    for (const { spec, names } of importsOf(read(file))) {
      const target = resolve(file, spec);
      if (!target) continue;
      const code = read(target);
      if (directive(code) !== "use client") queue.push(target);
      else for (const name of names) if (isValue(code, name)) found.push(`${path.basename(file)} prend ${name} dans ${path.basename(target)}`);
    }
  }
  expect(seen.size).toBeGreaterThan(50);
  return found;
}

describe("Frontière entre serveur et navigateur", () => {
  it("le serveur ne lit aucune constante d'un module « use client »", () => {
    expect(valuesTakenFromClient()).toEqual([]);
  });
});
