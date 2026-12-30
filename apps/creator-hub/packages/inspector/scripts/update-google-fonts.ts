/**
 * Rebuilds `src/lib/google-fonts/catalog.json`, the list the Google Fonts browser shows, from a
 * checkout of https://github.com/google/fonts:
 *
 *   git clone --depth 1 https://github.com/google/fonts /tmp/google-fonts
 *   node scripts/update-google-fonts.ts /tmp/google-fonts
 *
 * The list ships with the editor because the only Google endpoints that serve it need an API key
 * or allow no other origin. A family the font API does not serve, or not in every style its
 * metadata names, is left out or trimmed: the browser must not offer a download that fails.
 */
import { execFileSync } from 'child_process';
import fs from 'fs';
import { join, resolve } from 'path';

const CSS_API = 'https://fonts.googleapis.com/css2';
const OUTPUT = resolve(import.meta.dirname, '../src/lib/google-fonts/catalog.json');
const LICENSE_FILES: Record<string, string> = {
  ofl: 'OFL.txt',
  apache: 'LICENSE.txt',
  ufl: 'UFL.txt',
};
const BATCH_SIZE = 20;
const CONCURRENCY = 8;

type Family = {
  name: string;
  category: string;
  dir: string;
  normal: number[];
  italic: number[];
};

const field = (text: string, key: string) =>
  new RegExp(`^\\s*${key}: "?([^"\\n]+)"?`, 'm').exec(text)?.[1];

const tracked = new Set<string>();

function hasFile(root: string, path: string): boolean {
  if (!tracked.size) {
    const options = { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 } as const;
    const listing = execFileSync('git', ['ls-tree', '-r', '--name-only', 'HEAD'], options);
    for (const line of listing.split('\n')) tracked.add(line);
  }
  return tracked.has(path);
}

function readFamily(root: string, dir: string): Family | null {
  const file = join(root, dir, 'METADATA.pb');
  const license = LICENSE_FILES[dir.split('/')[0]];
  // The license has to travel with the font, so a family without one is of no use here.
  if (!fs.existsSync(file) || !hasFile(root, `${dir}/${license}`)) return null;
  const text = fs.readFileSync(file, 'utf8');
  const name = field(text, 'name');
  const category = field(text, 'category');
  // Icon, emoji and blank fonts draw no text a scene could use.
  if (!name || !category || /classifications: "SYMBOLS"/.test(text) || /Emoji|Blank/.test(name))
    return null;

  const weightAxis = (text.match(/^axes \{[^}]*\}/gm) ?? []).find(a => /tag: "wght"/.test(a));
  const range = weightAxis && {
    min: Number(field(weightAxis, 'min_value')),
    max: Number(field(weightAxis, 'max_value')),
  };
  const weightsOf = (style: string) => {
    const own = (text.match(/^fonts \{[^}]*\}/gm) ?? [])
      .filter(f => field(f, 'style') === style)
      .map(f => Number(field(f, 'weight')));
    if (!own.length || !range) return [...new Set(own)].sort((a, b) => a - b);
    const steps = [100, 200, 300, 400, 500, 600, 700, 800, 900];
    return steps.filter(w => w >= range.min && w <= range.max);
  };
  return { name, category, dir, normal: weightsOf('normal'), italic: weightsOf('italic') };
}

const spec = ({ name, normal, italic }: Family) =>
  `family=${encodeURIComponent(name)}:ital,wght@` +
  [...normal.map(w => `0,${w}`), ...italic.map(w => `1,${w}`)].join(';');

/** Every face the API serves of `families`, as `name|ital|weight`. It answers 200 without the families and weights it lacks. */
async function servedFaces(families: Family[]): Promise<Set<string>> {
  for (let attempt = 0; ; attempt++) {
    const response = await fetch(`${CSS_API}?${families.map(spec).join('&')}`).catch(() => null);
    if (response?.ok) {
      const faces = (await response.text()).matchAll(
        /font-family: '([^']+)';\s*font-style: (\w+);\s*font-weight: (\d+);[^}]*\.ttf\)/g,
      );
      return new Set([...faces].map(([, name, style, weight]) => `${name}|${style}|${weight}`));
    }
    // None of the families in the request exists.
    if (response?.status === 400) return new Set();
    if (attempt === 4) throw new Error(`The font API keeps failing (${response?.status})`);
    await new Promise(done => setTimeout(done, 1000 * 2 ** attempt));
  }
}

async function served(families: Family[]): Promise<Family[]> {
  const faces = await servedFaces(families);
  return families
    .map(family => ({
      ...family,
      normal: family.normal.filter(w => faces.has(`${family.name}|normal|${w}`)),
      italic: family.italic.filter(w => faces.has(`${family.name}|italic|${w}`)),
    }))
    .filter(({ name, normal, italic }) => {
      const kept = normal.length + italic.length > 0;
      if (!kept) console.log(`Not served: ${name}`);
      return kept;
    });
}

const root = process.argv[2];
if (!root) throw new Error('Usage: node scripts/update-google-fonts.ts <google/fonts checkout>');

const families = Object.keys(LICENSE_FILES)
  .flatMap(license => fs.readdirSync(join(root, license)).map(name => `${license}/${name}`))
  .map(dir => readFamily(root, dir))
  .filter(family => family !== null);

const batches: Family[][] = [];
for (let i = 0; i < families.length; i += BATCH_SIZE)
  batches.push(families.slice(i, i + BATCH_SIZE));

const results: Family[] = [];
await Promise.all(
  Array.from({ length: CONCURRENCY }, async () => {
    for (let batch = batches.pop(); batch; batch = batches.pop())
      results.push(...(await served(batch)));
  }),
);

// A family can have two folders while it moves between licenses.
const byName = new Map(results.map(family => [family.name, family]));
const lines = [...byName.values()]
  .sort((a, b) => (a.name < b.name ? -1 : 1))
  .map(({ name, category, dir, normal, italic }) =>
    [name, category, dir, normal.join(','), italic.join(',')].join('|'),
  );
fs.writeFileSync(OUTPUT, JSON.stringify(lines, null, 2) + '\n');
console.log(`${lines.length} families written to ${OUTPUT}`);
