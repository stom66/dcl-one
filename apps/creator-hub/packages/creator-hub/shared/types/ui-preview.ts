/** What to put in a UI preview bundle: the UI kits a scene uses and, to preview one, a file of the scene. */
export interface UiPreviewRequest {
  /** npm names of UI kits installed in the scene. */
  kits: string[];
  /** Scene-relative path of a `.tsx` file whose exports the preview renders. */
  file?: string;
}

export type UiPreviewBundle = { ok: true; code: string } | { ok: false; error: string };
