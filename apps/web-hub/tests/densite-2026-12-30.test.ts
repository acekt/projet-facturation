import fs from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";

/**
 * Tailles de l'interface (ADR-0109) : l'échelle est celle du thème commun, vérifiée avec le poste. Ici, on s'assure seulement
 * qu'aucun écran du Hub n'écrit la sienne : une taille en pixels ne suivrait ni l'ordinateur, ni le téléphone.
 */
function* sources(dir: string): Generator<string> {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* sources(full);
    else if (/\.tsx?$/.test(entry.name)) yield full;
  }
}

it("aucun écran n'écrit une taille de texte, une hauteur ou une marge en dur", () => {
  const files = [...sources(path.resolve(process.cwd(), "src"))];
  expect(files.length).toBeGreaterThan(80);
  const fixed = files.flatMap((file) =>
    fs.readFileSync(file, "utf8").split("\n").flatMap((line, index) =>
      [
        ...(line.match(/(?<![\w-])text-\[[\d.]+(?:px|rem)\]/g) ?? []),
        // Un trait de 3 px ou moins reste un trait.
        ...(line.match(/(?<![\w-])(?:min-|max-)?(?:h|w|size|p[xytblrse]?|m[xytblrse]?|gap(?:-[xy])?|basis)-\[[\d.]+px\]/g) ?? []).filter((found) => !/\[[0-3](?:\.\d+)?px\]/.test(found)),
      ].map((found) => `${path.relative(process.cwd(), file)}:${index + 1} ${found}`)
    )
  );
  expect(fixed).toEqual([]);
});
