import { useEffect, useMemo, useRef, useState } from 'react';

import type { RenderedChild } from '../../../lib/logic/ui-preview';
import { useAppSelector } from '../../../redux/hooks';
import { getPlatform } from '../../../redux/ui-designer';
import { buildPreviewRequest } from '../code/preview-source';
import { canPreview, useCodeState } from '../code/store';
import { kitSandbox } from '../code/store-kits';
import type { CodeUINode } from '../code/types';

export interface KitPreview {
  /** What each kit element of the open file draws, by node id. */
  nodes: Record<number, RenderedChild[]>;
  errors: Record<number, string>;
  /** Why nothing could be drawn. */
  error?: string;
  byId: Map<number, CodeUINode>;
}

const NOTHING = { nodes: {}, errors: {} };

/** Draws the open file's kit components by running the kit, each time the file changes. */
export function useKitPreview(): KitPreview {
  const { parsed, program, source, kits, filename } = useCodeState();
  const platform = useAppSelector(getPlatform);
  const [drawn, setDrawn] = useState<Omit<KitPreview, 'byId'>>(NOTHING);
  const drawnFile = useRef<string | null>(null);

  const byId = useMemo(() => {
    const map = new Map<number, CodeUINode>();
    const walk = (node: CodeUINode) => {
      map.set(node.entity as unknown as number, node);
      node.children.forEach(walk);
    };
    if (parsed) walk(parsed.root);
    return map;
  }, [parsed]);

  useEffect(() => {
    if (drawnFile.current !== filename) {
      drawnFile.current = filename;
      setDrawn(NOTHING);
    }
    if (!parsed || !program || !canPreview()) return;
    const request = buildPreviewRequest(parsed, program, source, platform);
    if (!request) return;
    let current = true;
    kitSandbox(platform)
      .then(sandbox => sandbox.renderNodes(request))
      .then(result => current && setDrawn(result))
      .catch(e => {
        if (current) setDrawn({ ...NOTHING, error: e instanceof Error ? e.message : String(e) });
      });
    return () => {
      current = false;
    };
  }, [parsed, program, source, platform, kits, filename]);

  return useMemo(() => ({ ...drawn, byId }), [drawn, byId]);
}
