import { parseSync } from 'oxc-parser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { setStorage } from '../../../lib/data-layer/client/storage';
import { createInMemoryStorage } from '../../../lib/logic/storage/in-memory';
import type { Storage } from '../../../lib/logic/storage/types';
import {
  createRootFromLayout,
  refreshUiKits,
  spliceInsertKit,
  spliceKitProp,
  spliceSetRootKit,
  undoCode,
} from './store';
import { refreshRoots, selectRootFile, set, state } from './store-core';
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
    { name: 'Tabs', template: '<Tabs><Bar id="{id}" /></Tabs>', children: true },
  ],
  layouts: [
    { name: 'Score', label: 'Score', file: 'layouts/Score.tsx' },
    { name: 'Gone', label: 'Gone', file: 'layouts/Gone.tsx' },
  ],
};
const LAYOUT = `/** @jsx ReactEcs.createElement */
import ReactEcs, { UiEntity } from '@dcl/sdk/react-ecs'
import { Bar } from '${KIT}'

export function Score() {
  return (
    <UiEntity>
      <Bar id="score" />
    </UiEntity>
  )
}
`;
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
  set({ kits: [], kitsKnown: false });
  await write('package.json', JSON.stringify({ dependencies: { [KIT]: '1' } }));
  await write(`node_modules/${KIT}/package.json`, '{"version":"1.0.0","dclUiKit":"ui-kit.json"}');
  await write(`node_modules/${KIT}/ui-kit.json`, JSON.stringify(MANIFEST));
  await write(`node_modules/${KIT}/layouts/Score.tsx`, LAYOUT);
  await write('src/index.ts', 'export function main() {}\n');
  await refreshRoots();
  await refreshUiKits();
});

afterEach(() => setStorage(undefined as unknown as Storage));

describe('when adding a kit component', () => {
  it('should put it inside a container of the kit, with its import', async () => {
    await open(hud('<Column></Column>'));

    await spliceInsertKit(id(state.parsed!.root), KIT, 'Bar');
    const source = await read(HUD);

    expect(source).toMatch(/<Column>\s*<Bar id="bar1" \/>\s*<\/Column>/);
    expect(source).toContain(`import { Column, Bar } from '${KIT}'`);
    expect(await valid(HUD)).toBe(true);
  });

  it('should import the other components its template uses', async () => {
    await open(hud('<Column></Column>'));

    await spliceInsertKit(id(state.parsed!.root), KIT, 'Tabs');

    expect(await read(HUD)).toMatch(/import \{ Column, Tabs, Bar \}/);
    expect(await valid(HUD)).toBe(true);
  });

  it('should add nothing inside a component that holds no elements', async () => {
    const source = hud('<Column><Bar id="a" /></Column>', 'Bar, Column');
    await open(source);

    await spliceInsertKit(id(state.parsed!.root.children[0]), KIT, 'Bar');

    expect(await read(HUD)).toBe(source);
  });

  it('should call the kit setup in the generated index', async () => {
    await open(hud('<Column></Column>'));

    await spliceInsertKit(id(state.parsed!.root), KIT, 'Bar');

    expect(await read(INDEX)).toContain(`import { mountDemo } from '${KIT}'`);
    expect(await read(INDEX)).toMatch(/\n\s+mountDemo\(\)\n/);
    expect(await valid(INDEX)).toBe(true);
  });

  it('should fill an empty GUI', async () => {
    await open(
      `import ReactEcs from '@dcl/sdk/react-ecs'\n\nexport function Hud() {\n  return null\n}\n`,
    );

    await spliceSetRootKit(KIT, 'Bar');

    expect(await read(HUD)).toMatch(/<Bar id="bar1" \/>/);
    expect(await valid(HUD)).toBe(true);
  });
});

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

describe('when adding a layout of the kit', () => {
  it('should add it as a GUI, wire it and open it', async () => {
    expect(await createRootFromLayout(KIT, 'Score')).toBe('Score');

    expect(await read('src/ui/Score.tsx')).toBe(LAYOUT);
    expect(state.filename).toBe('src/ui/Score.tsx');
    expect(await read(INDEX)).toContain('<Score />');
    expect(await read(INDEX)).toContain('mountDemo()');
  });

  it('should give a second copy a name of its own', async () => {
    await createRootFromLayout(KIT, 'Score');

    const name = await createRootFromLayout(KIT, 'Score');

    expect(name).not.toBe('Score');
    expect(await read(`src/ui/${name}.tsx`)).toContain(`export function ${name}()`);
    expect(await read('src/ui/Score.tsx')).toBe(LAYOUT);
  });

  it('should say when the file is missing', async () => {
    expect(await createRootFromLayout(KIT, 'Gone')).toBeNull();
    expect(state.error).toContain("Can't add Gone");
  });

  it('should pass the scene theme to the kit setup', async () => {
    await write('src/ui/theme.ts', "export const theme = { colors: { primary: '#ff0000' } }\n");

    await createRootFromLayout(KIT, 'Score');

    expect(await read(INDEX)).toContain('mountDemo({ theme })');
    expect(await read(INDEX)).toContain("import { theme } from './theme'");
  });

  it('should leave a theme file of another kind out of it', async () => {
    await write('src/ui/theme.ts', "export const colours = ['#ff0000']\n");

    await createRootFromLayout(KIT, 'Score');

    expect(await read(INDEX)).toContain('mountDemo()');
    expect(await read(INDEX)).not.toContain("'./theme'");
  });
});
