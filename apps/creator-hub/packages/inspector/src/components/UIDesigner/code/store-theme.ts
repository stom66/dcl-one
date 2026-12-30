import { getStorage } from '../../../lib/data-layer/client/storage';
import { getCodeParser } from '../../../lib/logic/code-parser';
import { applyEdits, type Edit, ensureNamedImport, importClashes } from './emit-adapter';
import { relativeImport } from './imports';
import { readIfExists, set, state, writeToDisk } from './store-core';
import {
  generateThemeFile,
  readThemeColors,
  THEME_NAME,
  themeColorEdits,
  UI_THEME,
} from './theme-file';
import { DECENTRALAND_THEME, THEME_COLOR_KEYS, type ThemeColors } from './theme-presets';

const NOT_A_THEME = `${UI_THEME} has no \`export const theme = { colors: { … } }\` the editor can change. Edit it in the code, or rename it to use a theme from here.`;

let pendingThemeWrites = 0;
let lastRead: string | undefined;

async function parseTheme(source: string): Promise<unknown | null> {
  const result = await getCodeParser()?.parse(UI_THEME, source);
  return !result || (result.errors && result.errors.length > 0) ? null : result.program;
}

const sameColors = (a: Partial<ThemeColors> | null, b: Partial<ThemeColors> | null): boolean =>
  a === b || (!!a && !!b && THEME_COLOR_KEYS.every(k => a[k] === b[k]));

/** Read the scene's theme from disk; it is null when there is no theme file or none that can be read. */
export async function refreshTheme(): Promise<void> {
  const storage = getStorage();
  if (!storage || pendingThemeWrites > 0) return;
  let source: string;
  try {
    source = await readIfExists(storage, UI_THEME);
    if (source === lastRead) return;
    const program = source.trim() ? await parseTheme(source) : null;
    // The panel changed the theme while this read ran: what it wrote is newer.
    if (pendingThemeWrites > 0) return;
    lastRead = source;
    const theme = program ? readThemeColors(program) : null;
    if (!sameColors(theme, state.theme) || state.themeError) set({ theme, themeError: null });
  } catch {
    return;
  }
}

/** Give the scene's theme these colours, making the theme file when there is none. False when the file can't be changed. */
export async function setThemeColorsUnlocked(colors: Partial<ThemeColors>): Promise<boolean> {
  const storage = getStorage();
  if (!storage) return false;
  pendingThemeWrites++;
  try {
    const source = await readIfExists(storage, UI_THEME);
    let next: string;
    if (!source.trim()) {
      next = generateThemeFile({ ...DECENTRALAND_THEME.colors, ...colors });
    } else {
      const program = await parseTheme(source);
      const edits = program ? themeColorEdits(program, colors) : null;
      if (!edits) {
        set({ themeError: NOT_A_THEME });
        return false;
      }
      next = applyEdits(source, edits);
    }
    if (next !== source && !(await writeToDisk(UI_THEME, next))) {
      set({ themeError: `${UI_THEME} could not be saved.` });
      return false;
    }
    lastRead = next;
    set({ theme: readThemeColors(await parseTheme(next)), themeError: null });
    return true;
  } catch {
    set({ themeError: `${UI_THEME} could not be read.` });
    return false;
  } finally {
    pendingThemeWrites--;
  }
}

/** The edits that import the theme into the open file; null when that file uses the name `theme` for something else. */
export function themeImportEdits(): Edit[] | null {
  if (!state.program || !state.filename) return null;
  const from = relativeImport(state.filename, UI_THEME);
  if (importClashes(state.program as any, THEME_NAME, from)) return null;
  return ensureNamedImport(state.program as any, THEME_NAME, from);
}
