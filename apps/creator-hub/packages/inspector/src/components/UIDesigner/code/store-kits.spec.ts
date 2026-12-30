import { parseSync } from 'oxc-parser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { setStorage } from '../../../lib/data-layer/client/storage';
import { createInMemoryStorage } from '../../../lib/logic/storage/in-memory';
import type { Storage } from '../../../lib/logic/storage/types';
import { openFilePreview, refreshUiKits, spliceKitProp, undoCode } from './store';
import { refreshRoots, regenerateAggregator, selectRootFile, set, state } from './store-core';
import type { CodeUINode } from './types';

vi.mock('../../../lib/logic/code-parser', () => ({
  getCodeParser: () => ({
    parse: async (filename: string, source: string) => {
      const { program, comments, errors } = parseSync(filename, source);
      return { program, comments, errors };
    },
  }),
}));

const KIT = 'demo-kit';
const HUD = 'src/ui/Hud.tsx';
const INDEX = 'src/ui/index.tsx';
const MANIFEST = {
  name: 'Demo',
  setup: 'mountDemo',
  components: [
    { name: 'Bar', template: '<Bar id="{id}" />', props: [{ name: 'value', type: 'number' }] },
    { name: 'Column', children: true, props: [{ name: 'uiTransform', type: 'code' }] },
  ],
};
const hud = (
  body: string,
  imports = 'Column',
) => `import ReactEcs, { UiEntity } from '@dcl/sdk/react-ecs'
import { ${imports} } from '${KIT}'

export function Hud() {
  return ${body}
}
`;

let storage: Storage;
const write = (path: string, text: string) =>
  storage.writeFile(path, new TextEncoder().encode(text) as unknown as Buffer);
const read = async (path: string) =>
  new TextDecoder().decode((await storage.readFile(path)) as unknown as Uint8Array);
const valid = async (path: string) => parseSync(path, await read(path)).errors.length === 0;

const id = (node: CodeUINode) => node.entity as unknown as number;
const open = async (source: string) => {
  await write(HUD, source);
  await refreshRoots();
  await selectRootFile(HUD);
};

beforeEach(async () => {
  storage = createInMemoryStorage();
  setStorage(storage);
  set({ kits: [] });
  await write('package.json', JSON.stringify({ dependencies: { [KIT]: '1' } }));
  await write(`node_modules/${KIT}/package.json`, '{"version":"1.0.0","dclUiKit":"ui-kit.json"}');
  await write(`node_modules/${KIT}/ui-kit.json`, JSON.stringify(MANIFEST));
  await write('src/index.ts', 'export function main() {}\n');
  await refreshRoots();
  await refreshUiKits();
});

afterEach(() => setStorage(undefined as unknown as Storage));

describe('when setting a prop of a kit component', () => {
  const bar = () => state.parsed!.root.children[0];

  beforeEach(() => open(hud('<Column><Bar id="a" /></Column>', 'Bar, Column')));

  it('should write it, change it, and take it out again', async () => {
    await spliceKitProp(id(bar()), { name: 'value', type: 'number' }, 5);
    expect(await read(HUD)).toContain('value={5}');

    await spliceKitProp(id(bar()), { name: 'value', type: 'number' }, 6);
    expect(await read(HUD)).toContain('value={6}');
    expect(bar().kit?.props).toContainEqual(expect.objectContaining({ name: 'value', value: 6 }));

    await spliceKitProp(id(bar()), { name: 'value', type: 'number' }, undefined);
    expect(await read(HUD)).not.toContain('value=');
  });

  it('should write a colour as an object', async () => {
    await spliceKitProp(id(bar()), { name: 'tint', type: 'color' }, { r: 1, g: 0.33333, b: 0 });

    expect(await read(HUD)).toContain('tint={{ r: 1, g: 0.333, b: 0, a: 1 }}');
  });

  it('should be undone in one step', async () => {
    const before = await read(HUD);
    await spliceKitProp(id(bar()), { name: 'value', type: 'number' }, 5);

    await undoCode();

    expect(await read(HUD)).toBe(before);
  });
});

describe('when a GUI uses the kit', () => {
  const wire = async () => {
    await write(HUD, hud('<Column></Column>'));
    await regenerateAggregator(await refreshRoots());
    return read(INDEX);
  };

  it('should call the kit setup in the generated index', async () => {
    const index = await wire();

    expect(index).toContain(`import { mountDemo } from '${KIT}'`);
    expect(index).toMatch(/\n\s+mountDemo\(\)\n/);
    expect(await valid(INDEX)).toBe(true);
  });

  it('should pass the scene theme to the setup', async () => {
    await write('src/ui/theme.ts', "export const theme = { colors: { primary: '#ff0000' } }\n");

    const index = await wire();

    expect(index).toContain('mountDemo({ theme })');
    expect(index).toContain("import { theme } from './theme'");
  });

  it('should leave a theme file of another kind out of it', async () => {
    await write('src/ui/theme.ts', "export const colours = ['#ff0000']\n");

    const index = await wire();

    expect(index).toContain('mountDemo()');
    expect(index).not.toContain("'./theme'");
  });
});

describe('when a preview and a file are picked right after each other', () => {
  const LAYER = 'src/hud.tsx';

  beforeEach(async () => {
    await write(LAYER, 'export class Hud extends Layer {}\n');
    await write(HUD, hud('<Column></Column>'));
    await refreshRoots();
  });

  it('should show the preview when it was picked last, though the file is still loading', async () => {
    const file = selectRootFile(HUD);
    const preview = openFilePreview(LAYER, 'desktop');
    await Promise.all([file, preview]);

    expect(state.preview?.filename).toBe(LAYER);
    expect(state.filename).toBeNull();
  });

  it('should show the file when it was picked last', async () => {
    const preview = openFilePreview(LAYER, 'desktop');
    const file = selectRootFile(HUD);
    await Promise.all([preview, file]);

    expect(state.preview).toBeNull();
    expect(state.filename).toBe(HUD);
  });
});
