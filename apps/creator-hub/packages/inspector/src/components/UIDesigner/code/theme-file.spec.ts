import { parseSync } from 'oxc-parser';
import { describe, expect, it } from 'vitest';

import { applyEdits } from './emit-adapter';
import { codeToUINodes } from './parse-adapter';
import {
  generateThemeFile,
  importsTheme,
  readThemeColors,
  themeColorEdits,
  themeKeyOf,
  toThemeHex,
  UI_THEME,
  withThemeColors,
} from './theme-file';
import { DECENTRALAND_THEME, matchPreset, THEME_COLOR_KEYS, THEME_PRESETS } from './theme-presets';

const parse = (source: string, file = UI_THEME) => {
  const r = parseSync(file, source);
  expect(r.errors).toEqual([]);
  return r.program;
};

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map(i => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

describe('the theme presets', () => {
  it('should each have every colour as #rrggbb and an id of their own', () => {
    expect(new Set(THEME_PRESETS.map(p => p.id)).size).toBe(THEME_PRESETS.length);
    for (const { colors } of THEME_PRESETS) {
      expect(Object.keys(colors)).toEqual([...THEME_COLOR_KEYS]);
      for (const hex of Object.values(colors)) expect(hex).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  it('should keep light lighter than dark in every theme', () => {
    for (const { colors } of THEME_PRESETS) {
      expect(luminance(colors.light)).toBeGreaterThan(luminance(colors.dark));
    }
  });
});

describe('the generated theme file', () => {
  it('should read back as the preset it was made from', () => {
    for (const preset of THEME_PRESETS) {
      const colors = readThemeColors(parse(generateThemeFile(preset.colors)));
      expect(colors).toEqual(preset.colors);
      expect(matchPreset(colors!)?.id).toBe(preset.id);
    }
  });
});

describe('when changing the colours of a theme file', () => {
  const HAND_WRITTEN = `import type { ThemeCustomize } from '@stom66/dcl-ui-component-kit'

// mine
export const theme: ThemeCustomize = {
  border: { width: 4 },
  colors: {
    primary: { r: 1, g: 0, b: 0, a: 1 }, // red
    accent: pick(),
  },
}
`;

  it('should change only those colours and import Color4 when it is missing', () => {
    const next = applyEdits(
      HAND_WRITTEN,
      themeColorEdits(parse(HAND_WRITTEN), { primary: '#00ff00', body: '#111111' })!,
    );
    expect(readThemeColors(parse(next))).toEqual({ primary: '#00ff00', body: '#111111' });
    expect(next).toContain("import { Color4 } from '@dcl/sdk/math'");
    for (const kept of ['// mine', 'border: { width: 4 }', '// red', 'accent: pick()']) {
      expect(next).toContain(kept);
    }
  });

  it('should make no edit when the colours are the same', () => {
    const source = generateThemeFile(DECENTRALAND_THEME.colors);
    expect(themeColorEdits(parse(source), DECENTRALAND_THEME.colors)).toEqual([]);
  });

  it('should refuse a file without a colours object', () => {
    expect(themeColorEdits(parse('export const theme = make()'), { body: '#111111' })).toBeNull();
  });
});

describe('when reading a theme expression', () => {
  it('should know the theme colours and nothing else', () => {
    expect(themeKeyOf('theme.colors.onPrimary')).toBe('onPrimary');
    expect(themeKeyOf('theme.colors.toString')).toBeNull();
    expect(themeKeyOf('state.color')).toBeNull();
  });

  it('should write a translucent colour with its alpha', () => {
    expect(toThemeHex({ r: 1, g: 0, b: 0, a: 0.5 })).toBe('#ff000080');
    expect(toThemeHex({ r: 1, g: 0, b: 0 })).toBe('#ff0000');
  });
});

describe('when drawing a node that takes colours from the theme', () => {
  const source = `import { theme } from '../../ui/theme'
export const Hud = () => <Label value="x" color={theme.colors.text} uiBackground={{ color: theme.colors.primary }} uiTransform={{ width: 10, borderColor: theme.colors.danger }} />`;
  const file = 'src/client/ui/Hud.tsx';
  const program = parse(source, file);
  const { root } = codeToUINodes(program as any, source)!;

  it('should fill in the colours and leave the parsed node as it is', () => {
    const drawn = withThemeColors(root, {
      text: '#ffffff',
      primary: '#ff0000',
      danger: '#0000ff',
    });
    expect(drawn.uiText?.color).toEqual({ r: 1, g: 1, b: 1, a: 1 });
    expect(drawn.uiBackground?.color).toEqual({ r: 1, g: 0, b: 0, a: 1 });
    expect(drawn.uiTransform).toMatchObject({
      width: 10,
      borderTopColor: { r: 0, g: 0, b: 1, a: 1 },
      borderLeftColor: { r: 0, g: 0, b: 1, a: 1 },
    });
    expect(root.uiBackground?.color).toBeUndefined();
    expect(withThemeColors(root, null)).toBe(root);
  });

  it('should count only an import of src/ui/theme.ts as the theme', () => {
    expect(importsTheme(program, file)).toBe(true);
    expect(importsTheme(program, 'src/Hud.tsx')).toBe(false);
  });
});
