/** An entity a component drew: its UI components as the renderer gets them, and what is inside it. */
export interface RenderedEntity {
  uiTransform?: Record<string, unknown>;
  uiBackground?: Record<string, unknown>;
  uiText?: Record<string, unknown>;
  uiInput?: Record<string, unknown>;
  uiDropdown?: Record<string, unknown>;
  children: RenderedChild[];
}

/** An entity, or the place where the node with that id goes. */
export type RenderedChild = RenderedEntity | { ref: number };

/** What the sandbox builds elements from. Expressions are JavaScript text over the file's own names. */
export interface PreviewElement {
  id: number;
  /** The expression that names the component, such as `ButtonText` or `Kit.ButtonText`. */
  component: string;
  attrs: { name: string; code: string }[];
  /** Set when the canvas wants the component's drawing: it is a kit's, not a plain widget. */
  kit?: boolean;
  children: PreviewChild[];
}

/** An element, text, or an expression that may turn out to be either text or something else to leave a place for. */
export type PreviewChild = PreviewElement | { text: string } | { id: number; code?: string };

export interface PreviewNodesRequest {
  root: PreviewElement;
  /** What each name the file imports stands for: `member` of `module`, or all of it. */
  imports: { local: string; module: string; member?: string }[];
  /** The file's own top-level names, in order. */
  declarations: { name: string; code: string }[];
}

export interface PreviewNodesResult {
  /** What each kit element drew, by node id. Missing where it failed or its parent never drew it. */
  nodes: Record<number, RenderedChild[]>;
  errors: Record<number, string>;
}

export interface PreviewFileRequest {
  /** The export to draw; the first that draws something when left out. */
  exportName?: string;
}

export interface PreviewFileResult {
  /** The exports that can be drawn. */
  exports: string[];
  shown: string | null;
  tree: RenderedChild[];
  error?: string;
}

export type PreviewPlatform = 'desktop' | 'mobile';

/** What the Creator Hub bundles; see `ui-preview.ts` in its main process. */
export interface UiPreviewRequest {
  kits: string[];
  file?: string;
}

export type UiPreviewBundle = { ok: true; code: string } | { ok: false; error: string };
