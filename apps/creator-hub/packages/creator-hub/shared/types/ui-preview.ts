/** What to put in a UI preview bundle: the UI kits a scene uses. */
export interface UiPreviewRequest {
  /** npm names of UI kits installed in the scene. */
  kits: string[];
}

export type UiPreviewBundle = { ok: true; code: string } | { ok: false; error: string };
