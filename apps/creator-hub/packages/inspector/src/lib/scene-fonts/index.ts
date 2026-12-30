import { useEffect, useSyncExternalStore } from 'react';

import { getDataLayerInterface } from '../../redux/data-layer';
import { getStorage } from '../data-layer/client/storage';
import type { Storage } from '../logic/storage/types';

/** `fontSrc` does not exist in older versions, so a scene using it there does not compile. */
export const FONT_SRC_MIN_SDK = '7.31.0';

export const FONTS_DIR = 'assets/fonts';

const ROOT = 'assets';
const MAX_DEPTH = 8;

export const isFontFile = (path: string): boolean => /\.ttf$/i.test(path);

/**
 * The scene's `.ttf` files. They are listed through the storage and not read from the asset
 * catalog because the Bevy editor's host builds that catalog with the published inspector, which
 * leaves fonts out of it.
 */
export async function listFontFiles(storage: Pick<Storage, 'list'>): Promise<string[]> {
  const found: string[] = [];
  const walk = async (dir: string, depth: number): Promise<void> => {
    const entries = await storage.list(dir).catch(() => []);
    for (const { name, isDirectory } of entries) {
      if (name.startsWith('.')) continue;
      const path = `${dir}/${name}`;
      if (!isDirectory && isFontFile(name)) found.push(path);
      if (isDirectory && depth < MAX_DEPTH) await walk(path, depth + 1);
    }
  };
  await walk(ROOT, 0);
  return found.sort((a, b) => a.localeCompare(b));
}

let fonts: string[] = [];
const listeners = new Set<() => void>();

export async function refreshSceneFonts(): Promise<void> {
  const storage = getStorage();
  if (!storage) return;
  const next = await listFontFiles(storage);
  if (next.join('\n') === fonts.join('\n')) return;
  fonts = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The scene's font files, listed again each time a component starts showing them. */
export function useSceneFonts(): string[] {
  useEffect(() => void refreshSceneFonts(), []);
  return useSyncExternalStore(subscribe, () => fonts);
}

/** The CSS family a scene's font file is registered under. */
export const sceneFontFamily = (path: string): string => `scene-font-${encodeURIComponent(path)}`;

const faces = new Map<string, Promise<void>>();

/** Registers a font file of the scene with the page, which then redraws the text using it. */
export function loadSceneFont(path: string): Promise<void> {
  const known = faces.get(path);
  if (known) return known;
  const loading = (async () => {
    try {
      const dataLayer = getDataLayerInterface();
      if (!dataLayer) throw new Error('No data layer');
      const { content } = await dataLayer.getFile({ path });
      const face = new FontFace(sceneFontFamily(path), content as BufferSource);
      document.fonts.add(await face.load());
    } catch (error) {
      // Tried again on the next use: the file may not be in the scene yet.
      faces.delete(path);
      console.warn(`Failed to load the font "${path}":`, error);
    }
  })();
  faces.set(path, loading);
  return loading;
}

/** Loads the font file a node's `fontSrc` names; `fonts` changing retries one that was missing. */
export function useSceneFont(fontSrc: unknown): void {
  const files = useSyncExternalStore(subscribe, () => fonts);
  const path = typeof fontSrc === 'string' && isFontFile(fontSrc) ? fontSrc : undefined;
  useEffect(() => {
    if (path) void loadSceneFont(path);
  }, [path, files]);
}
