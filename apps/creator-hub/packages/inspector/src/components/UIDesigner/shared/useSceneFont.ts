import { useEffect, useState } from 'react';

import { getDataLayerInterface } from '../../../redux/data-layer';

const loading = new Map<string, Promise<string | undefined>>();
let nextFont = 1;

async function load(src: string): Promise<string | undefined> {
  try {
    const dataLayer = getDataLayerInterface();
    if (!dataLayer) return undefined;
    const { content } = await dataLayer.getFile({ path: src.replace(/^\.?\//, '') });
    const family = `ui-designer-font-${nextFont++}`;
    const font = await new FontFace(family, new Uint8Array(content).buffer).load();
    document.fonts.add(font);
    return family;
  } catch {
    // Not in the scene, or not a font: the text shows in the default one.
    return undefined;
  }
}

/** The CSS font family of a font file of the scene, as named by `uiText.fontSrc`; undefined until it is loaded. */
export function useSceneFont(src: string | undefined): string | undefined {
  const [family, setFamily] = useState<string>();
  useEffect(() => {
    setFamily(undefined);
    if (!src) return;
    let current = true;
    const font = loading.get(src) ?? load(src);
    loading.set(src, font);
    void font.then(name => {
      // A font added later can still load.
      if (!name) loading.delete(src);
      if (current) setFamily(name);
    });
    return () => {
      current = false;
    };
  }, [src]);
  return family;
}
