import { createPreviewHarness, type PreviewHarness } from './harness';
import type {
  PreviewFileRequest,
  PreviewFileResult,
  PreviewNodesRequest,
  PreviewNodesResult,
  PreviewPlatform,
} from './types';

const TIMEOUT_MS = 10_000;

type Call = { [M in keyof PreviewHarness]: { method: M; args: Parameters<PreviewHarness[M]> } };
type Reply = { id: number; ok: true; value: unknown } | { id: number; ok: false; error: string };

/** The worker's side of the channel, sent as text like the harness. */
function serve(harness: PreviewHarness, host: any) {
  host.addEventListener('unhandledrejection', (e: any) => e.preventDefault());
  host.onmessage = (first: any) => {
    const port = first.ports[0];
    // Calls run one after another: they share one engine.
    let queue = Promise.resolve();
    port.onmessage = ({ data }: any) => {
      queue = queue.then(async () => {
        try {
          const value = await (harness as any)[data.method](...data.args);
          port.postMessage({ id: data.id, ok: true, value });
        } catch (e: any) {
          port.postMessage({ id: data.id, ok: false, error: String((e && e.message) || e) });
        }
      });
    };
  };
}

/** `</script` would end the page's script early. */
const inScript = (text: string) => JSON.stringify(text).replace(/</g, '\\u003c');

function sandboxPage(): string {
  const worker = `(${serve.toString()})((${createPreviewHarness.toString()})(self), self)`;
  const csp =
    "default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob:; worker-src blob:";
  return `<!doctype html><meta http-equiv="Content-Security-Policy" content="${csp}"><script>
const worker = new Worker(URL.createObjectURL(new Blob([${inScript(worker)}], { type: 'text/javascript' })));
addEventListener('message', e => {
  if (e.source === parent && e.ports[0]) worker.postMessage(null, [e.ports[0]]);
}, { once: true });
</script>`;
}

/**
 * Runs a scene's UI code away from the editor. The frame has an origin of its own, so the code
 * can't reach the editor, its storage or the Creator Hub, and its policy leaves it no network. The
 * code runs in a worker inside it, so a loop that never ends doesn't stop the editor: the call times
 * out and the sandbox is thrown away.
 */
export class PreviewSandbox {
  private frame: HTMLIFrameElement;
  private port: MessagePort;
  private ready: Promise<void>;
  private nextId = 1;
  private pending = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void }>();
  disposed = false;

  constructor(code: string, platform: PreviewPlatform) {
    const { port1, port2 } = new MessageChannel();
    this.port = port1;
    this.port.onmessage = (e: MessageEvent<Reply>) => {
      const call = this.pending.get(e.data.id);
      if (!call) return;
      this.pending.delete(e.data.id);
      if (e.data.ok) call.resolve(e.data.value);
      else call.reject(new Error(e.data.error));
    };
    this.frame = document.createElement('iframe');
    this.frame.setAttribute('sandbox', 'allow-scripts');
    this.frame.setAttribute('aria-hidden', 'true');
    this.frame.title = 'UI preview sandbox';
    this.frame.style.display = 'none';
    this.frame.srcdoc = sandboxPage();
    this.frame.addEventListener(
      'load',
      () => this.frame.contentWindow?.postMessage(null, '*', [port2]),
      { once: true },
    );
    document.body.appendChild(this.frame);
    this.ready = this.call('load', [code, platform]);
    // Every render waits for it and reports its error.
    this.ready.catch(() => undefined);
  }

  private call<M extends keyof PreviewHarness>(
    method: M,
    args: Call[M]['args'],
  ): ReturnType<PreviewHarness[M]> {
    if (this.disposed) {
      return Promise.reject(new Error('The preview was closed')) as ReturnType<PreviewHarness[M]>;
    }
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error('The preview took too long'));
        this.dispose();
      }, TIMEOUT_MS);
      const settle =
        <T>(fn: (v: T) => void) =>
        (v: T) => {
          clearTimeout(timer);
          fn(v);
        };
      this.pending.set(id, { resolve: settle(resolve), reject: settle(reject) });
      this.port.postMessage({ id, method, args });
    }) as ReturnType<PreviewHarness[M]>;
  }

  async renderNodes(request: PreviewNodesRequest): Promise<PreviewNodesResult> {
    await this.ready;
    return this.call('renderNodes', [request]);
  }

  async renderFile(request: PreviewFileRequest): Promise<PreviewFileResult> {
    await this.ready;
    return this.call('renderFile', [request]);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.port.close();
    this.frame.remove();
    for (const { reject } of this.pending.values()) reject(new Error('The preview was closed'));
    this.pending.clear();
  }
}
