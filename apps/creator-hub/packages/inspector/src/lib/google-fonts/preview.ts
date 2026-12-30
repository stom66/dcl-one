import type { FontStyle, GoogleFont } from './catalog';

const CSS_API = 'https://fonts.googleapis.com/css2';

export type FontPreview = { font: GoogleFont; styles: FontStyle[] };

/**
 * The name a previewed family is registered under. The editor draws itself with some of the same
 * families (Inter), and a preview holds only a few glyphs of one, so it must not take its name.
 */
export const previewFamily = (family: string): string => `Google Fonts preview ${family}`;

export function previewUrl(previews: FontPreview[], text: string): string {
  const families = previews.map(({ font, styles }) => {
    const tuples = styles
      .map(({ weight, italic }) => [italic ? 1 : 0, weight])
      // The API refuses tuples that are out of order.
      .sort(([italicA, weightA], [italicB, weightB]) => italicA - italicB || weightA - weightB)
      .map(tuple => tuple.join(','));
    return `family=${encodeURIComponent(font.family)}:ital,wght@${tuples.join(';')}`;
  });
  const glyphs = [...new Set(text)].sort().join('');
  return `${CSS_API}?${families.join('&')}&text=${encodeURIComponent(glyphs)}`;
}

export const aliasFamilies = (css: string): string =>
  css.replace(/font-family: '([^']+)'/g, (_, family) => `font-family: '${previewFamily(family)}'`);

const loaded = new Map<string, Promise<void>>();

/** Makes the glyphs of `text` available in each previewed style. Offline, the text stays in the editor's font. */
export function loadPreviews(previews: FontPreview[], text: string): Promise<void> {
  if (!previews.length) return Promise.resolve();
  const url = previewUrl(previews, text);
  const known = loaded.get(url);
  if (known) return known;
  const loading = fetch(url)
    .then(async response => {
      if (!response.ok) throw new Error(`Google Fonts answered ${response.status}`);
      const style = document.createElement('style');
      style.textContent = aliasFamilies(await response.text());
      document.head.appendChild(style);
    })
    .catch(error => {
      loaded.delete(url);
      console.warn('Failed to load the font previews:', error);
    });
  loaded.set(url, loading);
  return loading;
}
