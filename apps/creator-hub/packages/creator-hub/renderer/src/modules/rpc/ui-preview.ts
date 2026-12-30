import { RPC, type Transport } from '@dcl/mini-rpc';

import type { Project } from '/shared/types/projects';
import type { UiPreviewBundle, UiPreviewRequest } from '/shared/types/ui-preview';

import { uiPreview } from '#preload';

export enum Method {
  BUNDLE = 'bundle',
}

export type Params = {
  [Method.BUNDLE]: UiPreviewRequest;
};

export type Result = {
  [Method.BUNDLE]: UiPreviewBundle;
};

/** Renderer-side UiPreview RPC server: bundles the open scene's UI in the main process. */
export class UiPreviewRPC extends RPC<Method, Params, Result> {
  constructor(transport: Transport, project: Project) {
    super('UiPreview', transport);
    this.handle('bundle', request => uiPreview.bundle(project.path, request));
  }
}
