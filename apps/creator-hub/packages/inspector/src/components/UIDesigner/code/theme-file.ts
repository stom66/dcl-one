/**
 * The scene's UI theme file, `src/ui/theme.ts`: `export const theme = { colors: { … } }`. Its colours
 * are read from the code and written back in place, so anything else in the file stays. The object
 * also fits the component kit's `ThemeCustomize`.
 *
 * @module
 */
import {
  color4ToRgbHex,
  color4ToRgba,
  hexToColor4,
  type Color4,
} from '../../ui/RgbaColorField/color';
import { keyName, unparen } from './ast-utils';
import { type Edit, ensureNamedImport, raw, setFieldsInObject } from './emit-adapter';
import { importsFile } from './imports';
import { type AnyNode, evalExpr } from './parse-eval';
import { THEME_COLOR_KEYS, type ThemeColorKey, type ThemeColors } from './theme-presets';
import type { CodeUINode } from './types';

export const UI_THEME = 'src/ui/theme.ts';
export const THEME_NAME = 'theme';
const MATH = '@dcl/sdk/math';
const HEX = /^#([0-9a-f]{6}|[0-9a-f]{8})$/i;
const THEME_EXPR = /^theme\.colors\.([A-Za-z]+)$/;

export const themeExpr = (key: ThemeColorKey): string => `${THEME_NAME}.colors.${key}`;

/** The theme colour a binding expression names, or null for any other expression. */
export function themeKeyOf(expr: string): ThemeColorKey | null {
  const key = THEME_EXPR.exec(expr)?.[1] as ThemeColorKey | undefined;
  return key && THEME_COLOR_KEYS.includes(key) ? key : null;
}

export function toThemeHex(color: Color4): string {
  const rgb = color4ToRgbHex(color);
  const alpha = Math.round(color4ToRgba(color).a * 255);
  return alpha >= 255 ? rgb : `${rgb}${Math.max(0, alpha).toString(16).padStart(2, '0')}`;
}

const colorCode = (hex: string) => raw(`Color4.fromHexString('${hex}')`);

export function generateThemeFile(colors: ThemeColors): string {
  const rows = THEME_COLOR_KEYS.map(k => `    ${k}: ${colorCode(colors[k]).text},`).join('\n');
  return `import { Color4 } from '${MATH}'

// The colours of this scene's UI. The Theme tab of the 2D editor changes them here,
// and every \`${THEME_NAME}.colors.…\` in the UI follows.
export const ${THEME_NAME} = {
  colors: {
${rows}
  },
}
`;
}

/** The object literal behind `as const`, `satisfies X` and parentheses. */
function objectLiteral(node: AnyNode | null | undefined): AnyNode | null {
  let n = node ? (unparen(node) as AnyNode) : null;
  while (n && (n.type === 'TSAsExpression' || n.type === 'TSSatisfiesExpression')) {
    n = unparen(n.expression as AnyNode) as AnyNode;
  }
  return n?.type === 'ObjectExpression' ? n : null;
}

function colorsObject(program: AnyNode): AnyNode | null {
  for (const stmt of (program.body ?? []) as AnyNode[]) {
    if (stmt.type !== 'ExportNamedDeclaration') continue;
    if (stmt.declaration?.type !== 'VariableDeclaration') continue;
    for (const d of stmt.declaration.declarations as AnyNode[]) {
      if (d.id?.name !== THEME_NAME) continue;
      const colors = ((objectLiteral(d.init)?.properties ?? []) as AnyNode[]).find(
        p => p.type === 'Property' && !p.computed && keyName(p.key) === 'colors',
      );
      return objectLiteral(colors?.value);
    }
  }
  return null;
}

function readColor(input: AnyNode): string | null {
  const node = unparen(input) as AnyNode;
  if (node.type === 'CallExpression') {
    const { callee } = node;
    const isHex =
      callee?.type === 'MemberExpression' &&
      callee.object?.name === 'Color4' &&
      callee.property?.name === 'fromHexString';
    const hex = isHex ? (node.arguments?.[0]?.value as unknown) : undefined;
    return typeof hex === 'string' && HEX.test(hex) ? hex.toLowerCase() : null;
  }
  const v = evalExpr(node);
  if (!v.ok || v.dynamic || !v.value || typeof v.value !== 'object') return null;
  const c = v.value as Color4;
  return [c.r, c.g, c.b].every(n => typeof n === 'number') ? toThemeHex(c) : null;
}

/** The theme's colours, without those that aren't plain values; null when the file has no `theme.colors` object. */
export function readThemeColors(program: unknown): Partial<ThemeColors> | null {
  const obj = colorsObject(program as AnyNode);
  if (!obj) return null;
  const out: Partial<ThemeColors> = {};
  for (const prop of (obj.properties ?? []) as AnyNode[]) {
    if (prop.type !== 'Property' || prop.computed) continue;
    const key = THEME_COLOR_KEYS.find(k => k === keyName(prop.key));
    const color = key && readColor(prop.value as AnyNode);
    if (key && color) out[key] = color;
  }
  return out;
}

/** The edits that give the theme file these colours; null when it has no `theme.colors` object. */
export function themeColorEdits(program: unknown, colors: Partial<ThemeColors>): Edit[] | null {
  const obj = colorsObject(program as AnyNode);
  if (!obj) return null;
  const current = readThemeColors(program) ?? {};
  const fields = Object.fromEntries(
    Object.entries(colors)
      .filter(([k, hex]) => current[k as ThemeColorKey] !== hex)
      .map(([k, hex]) => [k, colorCode(hex)]),
  );
  if (Object.keys(fields).length === 0) return [];
  return [...setFieldsInObject(obj, fields), ...ensureNamedImport(program as any, 'Color4', MATH)];
}

/** Whether `theme` in the module at `filename` is the scene's UI theme. */
export function importsTheme(program: unknown, filename: string): boolean {
  const body = ((program as AnyNode).body ?? []) as AnyNode[];
  return body.some(
    stmt =>
      stmt.type === 'ImportDeclaration' &&
      ((stmt.specifiers ?? []) as AnyNode[]).some(
        s =>
          s.type === 'ImportSpecifier' &&
          s.imported?.name === THEME_NAME &&
          s.local?.name === THEME_NAME,
      ) &&
      importsFile({ ...(program as AnyNode), body: [stmt] }, filename, UI_THEME),
  );
}

const STYLE_BAGS = {
  'core::UiTransform': 'uiTransform',
  'core::UiBackground': 'uiBackground',
  'core::UiText': 'uiText',
  'core::UiInput': 'uiInput',
  'core::UiDropdown': 'uiDropdown',
} as const;

const BORDER_COLORS = [
  'borderTopColor',
  'borderRightColor',
  'borderBottomColor',
  'borderLeftColor',
];

/** A copy of `node` with each colour it takes from the theme filled in, for drawing; the node itself when it takes none. */
export function withThemeColors(
  node: CodeUINode,
  colors: Partial<ThemeColors> | null | undefined,
): CodeUINode {
  if (!colors) return node;
  let out = node;
  for (const { field, variable } of node.bindings ?? []) {
    const key = themeKeyOf(variable);
    const hex = key && colors[key];
    const [componentId, path] = field.split('.');
    const bag = STYLE_BAGS[componentId as keyof typeof STYLE_BAGS];
    if (!hex || !bag || !path) continue;
    const color = hexToColor4(hex);
    const paths = path === 'borderColor' ? BORDER_COLORS : [path];
    out = {
      ...out,
      [bag]: {
        ...(out[bag] as Record<string, unknown> | undefined),
        ...Object.fromEntries(paths.map(p => [p, color])),
      },
    };
  }
  return out;
}
