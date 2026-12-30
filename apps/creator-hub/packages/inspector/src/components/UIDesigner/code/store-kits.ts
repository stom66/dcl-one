import { getStorage } from '../../../lib/data-layer/client/storage';
import {
  getUiPreviewBundler,
  type PreviewPlatform,
  PreviewSandbox,
} from '../../../lib/logic/ui-preview';
import { discoverUiKits, uiKitsKey } from './ui-kits';
import { loadAndParse, set, state } from './store-core';

/** Whether kit components can be run to draw them: only the Creator Hub can build them. */
export const canPreview = (): boolean => getUiPreviewBundler() !== undefined;

/** Look for UI kits in the scene; the open file is read again when they changed. */
export async function refreshUiKits(): Promise<void> {
  const storage = getStorage();
  if (!storage) return;
  const kits = await discoverUiKits(storage);
  if (uiKitsKey(kits) === uiKitsKey(state.kits)) {
    if (!state.kitsKnown) set({ kitsKnown: true });
    return;
  }
  set({ kits, kitsKnown: true });
  if (state.filename && state.source && !state.error) {
    await loadAndParse(state.filename, state.source, { persist: false });
  }
}

/** One sandbox that is replaced when the code or the device it runs for changes. */
class SandboxSlot {
  private current?: { key: string; sandbox: Promise<PreviewSandbox> };

  get(key: string, platform: PreviewPlatform, fresh = false): Promise<PreviewSandbox> {
    const full = `${key}#${platform}`;
    if (!fresh && this.current?.key === full) return this.current.sandbox;
    this.clear();
    const sandbox = this.open(platform);
    const entry = { key: full, sandbox };
    this.current = entry;
    // What failed, or ran out of time, is built again on the next request.
    sandbox.catch(() => this.forget(entry));
    return sandbox;
  }

  private async open(platform: PreviewPlatform) {
    const bundler = getUiPreviewBundler();
    if (!bundler) throw new Error('Previews need the Creator Hub');
    const bundle = await bundler.bundle({ kits: state.kits.map(k => k.module) });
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

/** The sandbox that draws the scene's kit components. */
export async function kitSandbox(platform: PreviewPlatform): Promise<PreviewSandbox> {
  const key = uiKitsKey(state.kits);
  const sandbox = await kitSlot.get(key, platform);
  return sandbox.disposed ? kitSlot.get(key, platform, true) : sandbox;
}
