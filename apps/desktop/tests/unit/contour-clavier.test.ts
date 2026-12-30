import fs from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";

/**
 * Contour du clavier (ADR-0109). Avec Tailwind 4, `outline-none` et `outline-hidden` mettent aussi à « none » le style que
 * reprend `focus-visible:outline-3` : le contour demandé juste après restait invisible sur presque tous les boutons.
 */
const ROOTS = ["app", "components", "../../packages/ui/src"];

function* sources(dir: string): Generator<string> {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* sources(full);
    else if (/\.tsx?$/.test(entry.name)) yield full;
  }
}

it("aucun composant n'annule le contour qu'il demande au clavier", () => {
  const faulty: string[] = [];
  let read = 0;
  for (const root of ROOTS) {
    for (const file of sources(path.resolve(process.cwd(), root))) {
      read++;
      fs.readFileSync(file, "utf8").split("\n").forEach((line, index) => {
        if (/(?<![\w:-])outline-(none|hidden)(?![\w-])/.test(line) && /focus-visible:outline-\d/.test(line)) faulty.push(`${path.relative(process.cwd(), file)}:${index + 1}`);
      });
    }
  }
  expect(read).toBeGreaterThan(100);
  expect(faulty).toEqual([]);
});
