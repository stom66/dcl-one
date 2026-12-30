import { createIframeStorage } from '../../logic/storage';
import type { Storage } from '../../logic/storage/types';
import { createIframeCodeParser } from '../../logic/code-parser';
import { createIframeUiPreview } from '../../logic/ui-preview';
import { setStorage } from './storage';

/** Open the inspector's client ends of the parent-window storage, code-parser and UI-preview channels. */
export function wireParentBridges(origin: string): Storage {
  const storage = createIframeStorage(origin);
  setStorage(storage);
  createIframeCodeParser(origin);
  createIframeUiPreview(origin);
  return storage;
}
