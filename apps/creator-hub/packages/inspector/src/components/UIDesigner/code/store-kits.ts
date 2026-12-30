import { getStorage } from '../../../lib/data-layer/client/storage';
import {
  getUiPreviewBundler,
  type PreviewPlatform,
  PreviewSandbox,
  type RenderedChild,
} from '../../../lib/logic/ui-preview';
import { discoverUiKits, uiKitsKey } from './ui-kits';
import { loadAndParse, readFromDisk, set, state, UNPARSED } from './store-core';

/** A file the canvas shows as it runs, without editing it; see `openFilePreview`. */
export interface FilePreview {
  filename: string;
  loading: boolean;
  /** The file's layouts, to pick one from. */
  exports: string[];
  shown: string | null;
  tree: RenderedChild[];
  error?: string;
}

/** Whether files and kit components can be run to draw them: only the Creator Hub can build them. */
export const canPreview = (): boolean => getUiPreviewBundler() !== undefined;

/** Look for UI kits in the scene; the open file is read again when they changed. */
export async function refreshUiKits(): Promise<void> {
  const storage = getStorage();
  if (!storage) return;
  const kits = await discoverUiKits(storage);
  if (uiKitsKey(kits) === uiKitsKey(state.kits)) return;
  set({ kits });
  if (state.filename && state.source && !state.error && !isPreviewPicked()) {
    await loadAndParse(state.filename, state.source, { persist: false });
  }
}

/** One sandbox that is replaced when the code or the device it runs for changes. */
class SandboxSlot {
  private current?: { key: string; sandbox: Promise<PreviewSandbox> };

  get(
    key: string,
    file: string | undefined,
    platform: PreviewPlatform,
    fresh = false,
  ): Promise<PreviewSandbox> {
    const full = `${key}#${file ?? ''}#${platform}`;
    if (!fresh && this.current?.key === full) return this.current.sandbox;
    this.clear();
    const sandbox = this.open(file, platform);
    const entry = { key: full, sandbox };
    this.current = entry;
    // What failed, or ran out of time, is built again on the next request.
    sandbox.catch(() => this.forget(entry));
    return sandbox;
  }

  private async open(file: string | undefined, platform: PreviewPlatform) {
    const bundler = getUiPreviewBundler();
    if (!bundler) throw new Error('Previews need the Creator Hub');
    const bundle = await bundler.bundle({ kits: state.kits.map(k => k.module), file });
    if (!bundle.ok) throw new Error(bundle.error);
    return new PreviewSandbox(bundle.code, platform);
  }

  private forget(entry: { key: string }) {
    if (this.current === entry) this.current = undefined;
  }

  clear() {
    const old = this.current;
    this.current = undefined;
    old?.sandbox.then(s => s.dispose()).catch(() => undefined);
  }
}

const kitSlot = new SandboxSlot();
const fileSlot = new SandboxSlot();

/** The sandbox that draws the scene's kit components. */
export async function kitSandbox(platform: PreviewPlatform): Promise<PreviewSandbox> {
  const key = uiKitsKey(state.kits);
  const sandbox = await kitSlot.get(key, undefined, platform);
  return sandbox.disposed ? kitSlot.get(key, undefined, platform, true) : sandbox;
}

let previewRun = 0;
let previewPicked = false;
let previewSource = '';

/** Changes whenever a preview is picked or closed, so that a slower load can tell it came too late. */
export const previewToken = (): number => previewRun;

/** Whether the canvas shows a preview, or will once its file is read. */
export const isPreviewPicked = (): boolean => previewPicked;

/**
 * Show a file the editor can't edit, such as a kit's `Layer` class, by running it. The file is built
 * again each time, since it can import from anywhere in the scene.
 */
export async function openFilePreview(
  filename: string,
  platform: PreviewPlatform,
  exportName?: string,
): Promise<void> {
  const run = ++previewRun;
  previewPicked = true;
  const same = state.preview?.filename === filename ? state.preview : null;
  previewSource = await readFromDisk(filename);
  if (run !== previewRun) return;
  set({
    ...UNPARSED,
    filename: null,
    source: '',
    error: null,
    preview: {
      filename,
      loading: true,
      exports: same?.exports ?? [],
      shown: exportName ?? same?.shown ?? null,
      tree: same?.tree ?? [],
    },
  });
  let next: FilePreview;
  try {
    const sandbox = await fileSlot.get(uiKitsKey(state.kits), filename, platform, true);
    const result = await sandbox.renderFile({
      exportName: exportName ?? same?.shown ?? undefined,
    });
    next = { filename, loading: false, ...result };
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    next = { filename, loading: false, exports: same?.exports ?? [], shown: null, tree: [], error };
  }
  if (run === previewRun && state.preview?.filename === filename) set({ preview: next });
}

/** Draw the previewed file again when it was changed on disk. */
export async function refreshFilePreview(platform: PreviewPlatform): Promise<void> {
  const open = state.preview;
  if (!open || open.loading) return;
  const source = await readFromDisk(open.filename);
  if (!source || source === previewSource || state.preview !== open) return;
  await openFilePreview(open.filename, platform, open.shown ?? undefined);
}

/** Forget a preview that another file took the canvas from. */
export function closeFilePreview(): void {
  previewRun++;
  previewPicked = false;
  fileSlot.clear();
}
