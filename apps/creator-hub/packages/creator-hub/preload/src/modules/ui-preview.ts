import type { UiPreviewBundle, UiPreviewRequest } from '/shared/types/ui-preview';

import { invoke } from '../services/ipc';

/** Bundle a scene's UI kits, and one of its files, for the inspector's preview sandbox. */
export async function bundle(path: string, request: UiPreviewRequest): Promise<UiPreviewBundle> {
  return invoke('uiPreview.bundle', path, request);
}
