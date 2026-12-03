import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const DESKTOP_ROOT = path.resolve(__dirname, '../..');
const REPO_ROOT = path.resolve(DESKTOP_ROOT, '../..');

const TARGET_DIRS = [
  path.join(DESKTOP_ROOT, 'components'),
  path.join(DESKTOP_ROOT, 'app'),
  path.join(REPO_ROOT, 'packages/ui/src/components'),
];

const FORBIDDEN_PLACEHOLDER_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: 'example prefix (ex: / Ex:)', regex: /\bex\s*:/i },
  { label: 'parenthesized example ((ex ...)', regex: /\(ex\b/i },
  { label: 'hardcoded email domain', regex: /@(entreprise|facturier|votre-entreprise|example|gmail|yahoo)\./i },
  { label: 'hardcoded phone prefix (+241)', regex: /\+241/i },
  { label: 'hardcoded sample city/country', regex: /\b(Libreville|Gabon)\b/i },
  { label: 'hardcoded sample entity/bank/product', regex: /\b(BGFI|Ndong|MBOUMBA|Extincteur|Ramette)\b/i },
  { label: 'hardcoded sample password', regex: /Passw0rd/i },
];

function collectTsxFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectTsxFiles(fullPath));
    } else if (entry.isFile() && entry.name.endsWith('.tsx')) {
      files.push(fullPath);
    }
  }

  return files;
}

describe('Generic input placeholders across desktop and shared UI', () => {
  it('never uses predefined examples or hardcoded sample values in placeholder props', () => {
    const violations: string[] = [];
    const checkedFiles = TARGET_DIRS.flatMap(collectTsxFiles);

    expect(checkedFiles.length).toBeGreaterThan(0);

    const placeholderAttrRegex = /(?:placeholder|addPlaceholder)\s*=\s*(?:"([^"]*)"|'([^']*)'|\{([\s\S]*?)\})/g;

    for (const filePath of checkedFiles) {
      const content = fs.readFileSync(filePath, 'utf8');
      let match: RegExpExecArray | null;

      while ((match = placeholderAttrRegex.exec(content)) !== null) {
        const rawValue = match[1] ?? match[2] ?? match[3] ?? '';
        for (const { label, regex } of FORBIDDEN_PLACEHOLDER_PATTERNS) {
          if (regex.test(rawValue)) {
            const relPath = path.relative(REPO_ROOT, filePath).replace(/\\/g, '/');
            violations.push(`${relPath}: ${label} -> ${rawValue.trim()}`);
          }
        }
      }
    }

    expect(violations).toEqual([]);
  });
});

