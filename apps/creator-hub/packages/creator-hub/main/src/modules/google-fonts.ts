import type { GoogleFontFiles, GoogleFontRequest } from '/shared/types/google-fonts';

const CSS_API = 'https://fonts.googleapis.com/css2';
const LICENSES = 'https://raw.githubusercontent.com/google/fonts/main';
const FONT_URL = /url\((https:\/\/fonts\.gstatic\.com\/[^)\s]+\.ttf)\)/;
const FAMILY = /^[A-Za-z0-9 ]{1,100}$/;
const LICENSE = /^(ofl|apache|ufl)\/[a-z0-9_]+\/(OFL|LICENSE|UFL)\.txt$/;
const TIMEOUT_MS = 60_000;
/** The explorers reject a larger font. */
const MAX_FONT_BYTES = 16 * 1024 * 1024;
/** The first bytes of a font with TrueType outlines, the only kind a scene can use. */
const TRUETYPE = 0x00010000;

function assertRequest({ family, weight, italic, license }: GoogleFontRequest): void {
  const valid =
    typeof family === 'string' &&
    FAMILY.test(family) &&
    Number.isInteger(weight) &&
    weight >= 1 &&
    weight <= 1000 &&
    typeof italic === 'boolean' &&
    typeof license === 'string' &&
    LICENSE.test(license);
  if (!valid) throw new Error('Invalid font request');
}

async function get(url: string, headers?: Record<string, string>): Promise<Response> {
  const response = await fetch(url, {
    headers,
    redirect: 'error',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`${new URL(url).hostname} answered ${response.status}`);
  return response;
}

const bytes = async (response: Response) => new Uint8Array(await response.arrayBuffer());

async function downloadFont({ family, weight, italic }: GoogleFontRequest): Promise<Uint8Array> {
  const style = `${encodeURIComponent(family)}:ital,wght@${italic ? 1 : 0},${weight}`;
  // Browsers that can do more get the font split into woff2 parts. One this old gets a single
  // TrueType file with every character, and of a variable font the instance with this weight.
  const css = await get(`${CSS_API}?family=${style}`, { 'User-Agent': 'Mozilla/4.0' });
  // It answers without the styles it doesn't have.
  const url = FONT_URL.exec(await css.text())?.[1];
  if (!url) throw new Error(`Google Fonts has no such style of ${family}`);

  const response = await get(url);
  if (Number(response.headers.get('content-length')) > MAX_FONT_BYTES) {
    throw new Error(`${family} is larger than the 16 MB a scene can use`);
  }
  const font = await bytes(response);
  if (font.byteLength > MAX_FONT_BYTES) {
    throw new Error(`${family} is larger than the 16 MB a scene can use`);
  }
  if (font.byteLength < 4 || new DataView(font.buffer).getUint32(0) !== TRUETYPE) {
    throw new Error(`${family} is not a TrueType font`);
  }
  return font;
}

/** Downloads one style of a Google Fonts family as a `.ttf` file, with the text of its license. */
export async function downloadGoogleFont(request: GoogleFontRequest): Promise<GoogleFontFiles> {
  assertRequest(request);
  const [font, license] = await Promise.all([
    downloadFont(request),
    get(`${LICENSES}/${request.license}`).then(bytes),
  ]);
  return { font, license };
}
