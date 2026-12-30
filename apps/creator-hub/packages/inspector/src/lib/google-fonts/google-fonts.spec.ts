import { describe, expect, it } from 'vitest';

import { defaultStyle, fontFileName, GOOGLE_FONTS, searchFonts, styleLabel } from './catalog';
import { aliasFamilies, previewUrl } from './preview';

const find = (family: string) => GOOGLE_FONTS.find(font => font.family === family)!;

describe('Google Fonts catalog', () => {
  it('should give every family a style and a license', () => {
    expect(GOOGLE_FONTS.length).toBeGreaterThan(1500);
    for (const font of GOOGLE_FONTS) {
      expect(font.styles.length).toBeGreaterThan(0);
      expect(font.license).toMatch(/^(ofl|apache|ufl)\/[a-z0-9_]+\/(OFL|LICENSE|UFL)\.txt$/);
    }
  });

  describe('when searching', () => {
    it('should put the families that start with the query first', () => {
      const [first] = searchFonts('lobster', null);
      expect(first.family).toBe('Lobster');
    });

    it('should keep to the category', () => {
      const found = searchFonts('', 'MONOSPACE');
      expect(found.length).toBeGreaterThan(0);
      expect(found.every(font => font.category === 'MONOSPACE')).toBe(true);
    });
  });

  describe('when naming a style', () => {
    it('should name the file after the family and the style', () => {
      expect(fontFileName(find('Press Start 2P'), { weight: 400, italic: false })).toBe(
        'PressStart2P-Regular.ttf',
      );
      expect(fontFileName(find('Inter'), { weight: 800, italic: true })).toBe(
        'Inter-ExtraBoldItalic.ttf',
      );
    });

    it('should label it with words', () => {
      expect(styleLabel({ weight: 800, italic: true })).toBe('Extra Bold Italic');
      expect(styleLabel({ weight: 400, italic: true })).toBe('Italic');
    });
  });

  it('should start from the upright style nearest to Regular', () => {
    expect(defaultStyle(find('Inter'))).toEqual({ weight: 400, italic: false });
    const bold = { weight: 700, italic: false };
    const font = { ...find('Inter'), styles: [{ weight: 400, italic: true }, bold] };
    expect(defaultStyle(font)).toEqual(bold);
  });
});

describe('Google Fonts previews', () => {
  it('should ask for the styles in the order the API takes', () => {
    const styles = [
      { weight: 700, italic: true },
      { weight: 700, italic: false },
      { weight: 400, italic: false },
    ];
    expect(previewUrl([{ font: find('Open Sans'), styles }], 'abba')).toBe(
      'https://fonts.googleapis.com/css2?family=Open%20Sans:ital,wght@0,400;0,700;1,700&text=ab',
    );
  });

  it('should not register a preview under the name of a font the editor uses', () => {
    expect(aliasFamilies("@font-face { font-family: 'Inter'; }")).toBe(
      "@font-face { font-family: 'Google Fonts preview Inter'; }",
    );
  });
});
