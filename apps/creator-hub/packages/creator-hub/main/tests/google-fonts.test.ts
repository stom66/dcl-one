import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { downloadGoogleFont } from '../src/modules/google-fonts';

const request = { family: 'Press Start 2P', weight: 400, italic: false, license: 'ofl/x/OFL.txt' };
const FONT_URL = 'https://fonts.gstatic.com/s/x/v1/x.ttf';
const TRUETYPE = [0, 1, 0, 0, 7];

describe('when downloading a Google font', () => {
  let css: string;
  let font: number[];
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    css = `@font-face { src: url(${FONT_URL}) format('truetype'); }`;
    font = TRUETYPE;
    fetchMock = vi.fn(async (url: string) => {
      if (url.startsWith('https://fonts.googleapis.com/')) return new Response(css);
      if (url === FONT_URL) return new Response(new Uint8Array(font));
      return new Response('OFL');
    });
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('should return the font file and its license', async () => {
    const files = await downloadGoogleFont(request);
    expect([...files.font]).toEqual(TRUETYPE);
    expect(new TextDecoder().decode(files.license)).toBe('OFL');
  });

  it('should ask for exactly the style that was picked', async () => {
    await downloadGoogleFont({ ...request, weight: 700, italic: true });
    expect(fetchMock.mock.calls[0][0]).toBe(
      'https://fonts.googleapis.com/css2?family=Press%20Start%202P:ital,wght@1,700',
    );
  });

  it('should reject a style the family does not have', async () => {
    css = '';
    await expect(downloadGoogleFont(request)).rejects.toThrow('no such style');
  });

  it('should not follow a font address outside Google', async () => {
    css = 'src: url(https://example.com/x.ttf)';
    await expect(downloadGoogleFont(request)).rejects.toThrow('no such style');
    expect(fetchMock).not.toHaveBeenCalledWith('https://example.com/x.ttf', expect.anything());
  });

  it('should reject a font without TrueType outlines', async () => {
    font = [...new TextEncoder().encode('OTTO0')];
    await expect(downloadGoogleFont(request)).rejects.toThrow('not a TrueType font');
  });

  it.each([
    { ...request, family: 'X&family=Y' },
    { ...request, weight: 400.5 },
    { ...request, license: '../../other/repo/main/OFL.txt' },
  ])('should refuse a malformed request without any fetch', async malformed => {
    await expect(downloadGoogleFont(malformed)).rejects.toThrow('Invalid font request');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
