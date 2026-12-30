import { parseSync } from 'oxc-parser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { setStorage } from '../../../lib/data-layer/client/storage';
import { createInMemoryStorage } from '../../../lib/logic/storage/in-memory';
import type { Storage } from '../../../lib/logic/storage/types';
import { bindAttribute, setThemeColors, spliceAddChild, undoCode } from './store';
import { refreshRoots, selectRootFile, set, state } from './store-core';
import { refreshTheme } from './store-theme';
import { UI_THEME } from './theme-file';
import { BOOTSWATCH_THEMES, DECENTRALAND_THEME } from './theme-presets';

vi.mock('../../../lib/logic/code-parser', () => ({
  getCodeParser: () => ({
    parse: async (filename: string, source: string) => {
      const { program, comments, errors } = parseSync(filename, source);
      return { program, comments, errors };
    },
  }),
}));

const HUD = 'src/ui/Hud.tsx';
const PANEL = 'src/client/ui/Panel.tsx';
const DARKLY = BOOTSWATCH_THEMES.find(t => t.id === 'darkly')!;

let storage: Storage;
const write = (path: string, text: string) =>
  storage.writeFile(path, new TextEncoder().encode(text) as unknown as Buffer);
const read = async (path: string) =>
  new TextDecoder().decode((await storage.readFile(path)) as unknown as Uint8Array);
const component = (name: string, head = '') =>
  `import ReactEcs, { UiEntity } from '@dcl/sdk/react-ecs'
${head}
export const ${name} = () => <UiEntity uiTransform={{ width: 300 }} />
`;
const open = async (filename: string, source: string) => {
  await write(filename, source);
  await refreshRoots();
  await selectRootFile(filename);
  return rootId();
};
const rootId = () => state.parsed!.root.entity as unknown as number;

beforeEach(async () => {
  storage = createInMemoryStorage();
  setStorage(storage);
  await refreshTheme();
  set({ theme: null, themeError: null, error: null });
});

afterEach(() => setStorage(undefined as unknown as Storage));

describe('when picking a theme', () => {
  it('should make the theme file, and change it in place the next time', async () => {
    expect(await setThemeColors(DECENTRALAND_THEME.colors)).toBe(true);
    expect(state.theme).toEqual(DECENTRALAND_THEME.colors);

    await write(UI_THEME, `${await read(UI_THEME)}\nexport const mine = 1\n`);
    expect(await setThemeColors(DARKLY.colors)).toBe(true);
    const source = await read(UI_THEME);
    expect(source).toContain('export const mine = 1');
    expect(source).toContain(DARKLY.colors.primary);
    expect(state.theme).toEqual(DARKLY.colors);
  });

  it('should leave a theme.ts of another shape alone and say why', async () => {
    const own = 'export const theme = makeTheme()\n';
    await write(UI_THEME, own);
    expect(await setThemeColors(DARKLY.colors)).toBe(false);
    expect(await read(UI_THEME)).toBe(own);
    expect(state.themeError).toContain(UI_THEME);
  });
});

describe('when the theme file changes on disk', () => {
  it('should follow it, and drop the theme when it is deleted', async () => {
    await setThemeColors(DECENTRALAND_THEME.colors);
    await write(UI_THEME, (await read(UI_THEME)).replace('#ff7538', '#123456'));
    await refreshTheme();
    expect(state.theme?.primary).toBe('#123456');
    await storage.delete(UI_THEME);
    await refreshTheme();
    expect(state.theme).toBeNull();
  });
});

describe('when linking a colour to the theme', () => {
  it('should write the reference and its import as one undo step', async () => {
    await setThemeColors(DARKLY.colors);
    const id = await open(PANEL, component('Panel'));
    await bindAttribute(id, 'color', 'theme.colors.primary', 'core::UiBackground');

    const source = await read(PANEL);
    expect(source).toContain("import { theme } from '../../ui/theme'");
    expect(source).toContain('color: theme.colors.primary');
    expect(parseSync(PANEL, source).errors).toEqual([]);
    expect(state.parsed?.usesTheme).toBe(true);

    await undoCode();
    expect(await read(PANEL)).not.toContain('theme');
  });

  it('should refuse in a file that uses the name theme for something else', async () => {
    await setThemeColors(DARKLY.colors);
    const id = await open(PANEL, component('Panel', 'const theme = 1'));
    await bindAttribute(id, 'color', 'theme.colors.primary', 'core::UiBackground');
    expect(await read(PANEL)).not.toContain('theme.colors');
    expect(state.error).toContain('theme');
  });
});

describe('when adding a widget', () => {
  it('should take its colours from the theme when the scene has one', async () => {
    await setThemeColors(DARKLY.colors);
    const id = await open(HUD, component('Hud'));
    await spliceAddChild(id, 'Button');
    const source = await read(HUD);
    expect(source).toContain('color={theme.colors.onPrimary}');
    expect(source).toContain("import { theme } from './theme'");
    expect(parseSync(HUD, source).errors).toEqual([]);
  });

  it('should be the plain widget when the scene has no theme or lacks a colour it takes', async () => {
    const id = await open(HUD, component('Hud'));
    await spliceAddChild(id, 'Button');
    set({ theme: { primary: '#ff0000' } });
    await spliceAddChild(rootId(), 'Button');
    expect(await read(HUD)).not.toContain('theme');
  });
});
