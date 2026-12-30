import type { Transport } from '@dcl/mini-rpc';
import { MessageTransport, RPC } from '@dcl/mini-rpc';

import type { UiPreviewBundle, UiPreviewRequest } from './types';

export enum Method {
  BUNDLE = 'bundle',
}

export type Params = {
  [Method.BUNDLE]: UiPreviewRequest;
};

export type Result = {
  [Method.BUNDLE]: UiPreviewBundle;
};

export const id = 'UiPreview';

export class Client extends RPC<Method, Params, Result> {
  constructor(transport: Transport) {
    super(id, transport);
  }

  bundle(request: UiPreviewRequest) {
    return this.request('bundle', request);
  }
}

let instance: Client | undefined;

export function createIframeUiPreview(origin: string): Client {
  if (!window.parent) {
    throw new Error('The UI preview requires the inspector to run inside an iframe');
  }
  instance = new Client(new MessageTransport(window, window.parent, origin));
  return instance;
}

/** Builds preview bundles; undefined outside the Creator Hub. */
export function getUiPreviewBundler(): Client | undefined {
  return instance;
}
