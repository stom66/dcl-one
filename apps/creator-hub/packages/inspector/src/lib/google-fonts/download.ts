import { getDataLayerInterface } from '../../redux/data-layer';
import { getSceneClient } from '../rpc/scene';
import { FONTS_DIR, refreshSceneFonts } from '../scene-fonts';
import { type FontStyle, fontFileName, type GoogleFont, licenseFileName } from './catalog';

const ASSETS_DIR = 'assets';
const FONTS_FOLDER = FONTS_DIR.slice(ASSETS_DIR.length + 1);

export const sceneFontPath = (font: GoogleFont, style: FontStyle): string =>
  `${FONTS_DIR}/${fontFileName(font, style)}`;

/**
 * Downloads one style of a font into the scene and returns the path a `fontSrc` takes. The host
 * does the download: a page only gets web fonts (woff2) from Google, which scenes can't use.
 */
export async function addGoogleFont(font: GoogleFont, style: FontStyle): Promise<string> {
  const host = getSceneClient();
  const dataLayer = getDataLayerInterface();
  if (!host || !dataLayer) throw new Error('Fonts can only be added from Creator Hub.');
  const { family, license } = font;
  const files = await host.downloadGoogleFont({ family, license, ...style });
  await dataLayer.importAsset({
    basePath: ASSETS_DIR,
    assetPackageName: FONTS_FOLDER,
    // Most of these licenses require their text to travel with the font.
    content: new Map([
      [fontFileName(font, style), files.font],
      [licenseFileName(font), files.license],
    ]),
  });
  await refreshSceneFonts();
  return sceneFontPath(font, style);
}
