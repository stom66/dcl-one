import { removeAttribute, setAttribute, setAttributeExpr } from './emit-adapter';
import { applySourceEdits, state } from './store-core';
import { astNodeFor, findCodeNode } from './store-nodes';
import type { UiKitProp } from './ui-kits';

/** Set a prop of a kit component; `undefined` removes it, back to the kit's default. */
export async function spliceKitPropUnlocked(
  entityId: number,
  prop: Pick<UiKitProp, 'name' | 'type'>,
  value: unknown,
): Promise<void> {
  const ast = astNodeFor(entityId) as Parameters<typeof setAttribute>[0] | undefined;
  if (!ast || !findCodeNode(state.parsed?.root, entityId)?.kit) return;
  if (value === undefined) {
    await applySourceEdits(removeAttribute(ast, state.source, prop.name));
    return;
  }
  if (prop.type === 'color') {
    const c = value as { r: number; g: number; b: number; a?: number };
    // A plain object is all the SDK's `Color4` type asks for, and it needs no import.
    const n = (channel: number) => Math.round(channel * 1000) / 1000;
    const code = `{ r: ${n(c.r)}, g: ${n(c.g)}, b: ${n(c.b)}, a: ${n(c.a ?? 1)} }`;
    await applySourceEdits(setAttributeExpr(ast, prop.name, code));
    return;
  }
  await applySourceEdits(setAttribute(ast, prop.name, value));
}
