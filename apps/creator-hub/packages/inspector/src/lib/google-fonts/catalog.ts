import lines from './catalog.json';

export type FontCategory = 'SANS_SERIF' | 'SERIF' | 'DISPLAY' | 'HANDWRITING' | 'MONOSPACE';

export type FontStyle = { weight: number; italic: boolean };

export type GoogleFont = {
  family: string;
  category: FontCategory;
  /** The license text in the google/fonts repository. */
  license: string;
  styles: FontStyle[];
};

export const FONT_CATEGORIES: { value: FontCategory; label: string }[] = [
  { value: 'SANS_SERIF', label: 'Sans serif' },
  { value: 'SERIF', label: 'Serif' },
  { value: 'DISPLAY', label: 'Display' },
  { value: 'HANDWRITING', label: 'Handwriting' },
  { value: 'MONOSPACE', label: 'Monospace' },
];

/** Shown first while nothing is searched for: the catalog carries no popularity to sort by. */
const FEATURED = [
  'Inter',
  'Roboto',
  'Montserrat',
  'Poppins',
  'Open Sans',
  'Oswald',
  'Bebas Neue',
  'Playfair Display',
  'Lobster',
  'Pacifico',
  'Press Start 2P',
  'Orbitron',
  'Bangers',
  'Fredoka',
  'Luckiest Guy',
  'Permanent Marker',
  'Cinzel',
  'Creepster',
  'Space Mono',
  'VT323',
];

const LICENSE_FILES: Record<string, string> = {
  ofl: 'OFL.txt',
  apache: 'LICENSE.txt',
  ufl: 'UFL.txt',
};

const WEIGHT_NAMES: Record<number, string> = {
  100: 'Thin',
  200: 'ExtraLight',
  300: 'Light',
  400: 'Regular',
  500: 'Medium',
  600: 'SemiBold',
  700: 'Bold',
  800: 'ExtraBold',
  900: 'Black',
};

const weights = (list: string) => (list ? list.split(',').map(Number) : []);

/** `line`: `family|category|folder in google/fonts|upright weights|italic weights`. */
function parse(line: string): GoogleFont {
  const [family, category, folder, normal, italic] = line.split('|');
  return {
    family,
    category: category as FontCategory,
    license: `${folder}/${LICENSE_FILES[folder.split('/')[0]]}`,
    styles: [
      ...weights(normal).map(weight => ({ weight, italic: false })),
      ...weights(italic).map(weight => ({ weight, italic: true })),
    ],
  };
}

export const GOOGLE_FONTS: GoogleFont[] = (() => {
  const fonts = (lines as string[]).map(parse);
  const featured = new Map(FEATURED.map((family, index) => [family, index]));
  const rank = ({ family }: GoogleFont) => featured.get(family) ?? FEATURED.length;
  return fonts.sort((a, b) => rank(a) - rank(b));
})();

export function searchFonts(query: string, category: FontCategory | null): GoogleFont[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const found = GOOGLE_FONTS.filter(
    font =>
      (!category || font.category === category) &&
      words.every(word => font.family.toLowerCase().includes(word)),
  );
  if (!words.length) return found;
  const startsWithQuery = (font: GoogleFont) =>
    font.family.toLowerCase().startsWith(words.join(' '));
  return found.sort((a, b) => Number(startsWithQuery(b)) - Number(startsWithQuery(a)));
}

/** Regular where the family has it, else the upright style nearest to it. */
export function defaultStyle({ styles }: GoogleFont): FontStyle {
  const distance = (style: FontStyle) => Math.abs(style.weight - 400) + (style.italic ? 1000 : 0);
  return styles.reduce((best, style) => (distance(style) < distance(best) ? style : best));
}

function styleToken({ weight, italic }: FontStyle): string {
  const name = WEIGHT_NAMES[weight];
  if (!italic) return name;
  return weight === 400 ? 'Italic' : `${name}Italic`;
}

/** `ExtraBold Italic` for the reader; `styleToken` is the same without spaces, for file names. */
export function styleLabel(style: FontStyle): string {
  return styleToken(style).replace(/([a-z])([A-Z])/g, '$1 $2');
}

const familyToken = (family: string) => family.replace(/ /g, '');

export const fontFileName = (font: GoogleFont, style: FontStyle): string =>
  `${familyToken(font.family)}-${styleToken(style)}.ttf`;

export const licenseFileName = (font: GoogleFont): string =>
  `${familyToken(font.family)}-LICENSE.txt`;
