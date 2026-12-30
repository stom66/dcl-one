import { getStorage } from '../../../lib/data-layer/client/storage';
import { getCodeParser } from '../../../lib/logic/code-parser';
import {
  applyEdits,
  type Edit,
  ensureReactEcsImport,
  importUnderFreeName,
  insertChild,
  insertSibling,
  removeAttribute,
  setAttribute,
  setAttributeExpr,
  setReturnJsx,
} from './emit-adapter';
import { renameOwnName } from './identifiers';
import { findComponentFn, findComponentIdSpan } from './parse-adapter';
import { uniqueFileName } from './root-naming';
import {
  applySourceEdits,
  decodeUtf8,
  ensureMainWired,
  loadAndParse,
  refreshRoots,
  regenerateAggregator,
  set,
  state,
  takenUiNames,
  TSX,
  UI_DIR,
  writeToDisk,
} from './store-core';
import { astNodeFor, findCodeLayoutParent, findCodeNode, guardChildren } from './store-nodes';
import { type DropPoint, freePositionFields, guardImportName, parentIsFree } from './store-splices';
import { findKitComponent, kitElementJsx, type UiKitComponent, type UiKitProp } from './ui-kits';

type Element = Parameters<typeof insertChild>[0];

/** The element a kit component's drop adds, under the name the file imports it by, and the edits that import takes. */
function newKitElement(
  module: string,
  component: UiKitComponent,
  free: boolean,
  pos?: DropPoint,
): { jsx: string; imports: Edit[] } | null {
  const program = state.program as any;
  const { local, edits } = importUnderFreeName(program, component.name, module);
  let jsx = kitElementJsx(component, state.source);
  if (local !== component.name) {
    // Only the element itself: what is inside it may need names of its own.
    jsx = jsx.replace(`<${component.name}`, `<${local}`);
    const close = `</${component.name}>`;
    if (jsx.endsWith(close)) jsx = `${jsx.slice(0, -close.length)}</${local}>`;
  }
  const imports = [...edits];
  // The template can use other names of the kit or the SDK: `<Row><Column /></Row>`, `Color4`.
  const inner = jsx.slice(jsx.indexOf(local) + local.length);
  const names = new Set([...inner.matchAll(/<([A-Z]\w*)/g)].map(m => m[1]));
  names.delete(local);
  for (const name of names) {
    if (name === 'UiEntity') {
      if (!guardImportName(name)) return null;
      imports.push(...ensureReactEcsImport(program, name));
      continue;
    }
    if (!guardImportName(name, module)) return null;
    imports.push(...importUnderFreeName(program, name, module).edits);
  }
  if (!free) return { jsx, imports };
  if (component.props.some(p => p.name === 'uiTransform')) {
    const at = jsx.indexOf(local) + local.length;
    const own = /^[^>]*?uiTransform=\{\{ /.exec(jsx);
    jsx = own
      ? `${own[0]}${freePositionFields(pos)}, ${jsx.slice(own[0].length)}`
      : `${jsx.slice(0, at)} uiTransform={{ ${freePositionFields(pos)} }}${jsx.slice(at)}`;
    return { jsx, imports };
  }
  if (!guardImportName('UiEntity')) return null;
  imports.push(...ensureReactEcsImport(program, 'UiEntity'));
  return {
    jsx: `<UiEntity uiTransform={{ ${freePositionFields(pos)} }}>\n  ${jsx}\n</UiEntity>`,
    imports,
  };
}

/** Imports that extend one statement land at one place, and are applied in the order given. */
const mergeEdits = (edits: Edit[]): Edit[] => {
  const byPlace = new Map<string, Edit>();
  for (const e of edits) {
    const key = `${e.start}:${e.end}`;
    const same = byPlace.get(key);
    if (!same) byPlace.set(key, { ...e });
    else if (!same.text.includes(e.text)) {
      // A second import from a module the file didn't import yet joins the first one's braces.
      const first = /^(\n?import \{ .*)( \} from '(.+)'\n?)$/.exec(same.text);
      const next = /^\n?import \{ (.*) \} from '(.+)'\n?$/.exec(e.text);
      same.text =
        first && next && first[3] === next[2]
          ? `${first[1]}, ${next[1]}${first[2]}`
          : same.text + e.text;
    }
  }
  return [...byPlace.values()];
};

async function afterInsert(): Promise<void> {
  // The kit's setup call belongs in the aggregator from its first use.
  if (state.kits.some(k => k.setup)) await regenerateAggregator(state.roots);
}

export async function spliceInsertKitUnlocked(
  anchorEntityId: number,
  module: string,
  name: string,
  dropType: 'before' | 'after' | 'inside' = 'inside',
  pos?: DropPoint,
): Promise<void> {
  const component = findKitComponent(state.kits, module, name);
  const ast = astNodeFor(anchorEntityId) as Element | undefined;
  if (!component || !ast || !state.program) return;
  const inside = dropType === 'inside';
  if (inside && !guardChildren(anchorEntityId, 'spliceInsertKit')) return;
  const parent = inside
    ? findCodeNode(state.parsed?.root, anchorEntityId)
    : findCodeLayoutParent(state.parsed?.root, anchorEntityId);
  const made = newKitElement(module, component, parentIsFree(parent), pos);
  if (!made) return;
  const element = inside
    ? insertChild(ast, state.source, made.jsx)
    : insertSibling(ast, state.source, made.jsx, dropType);
  await applySourceEdits(mergeEdits([...element, ...made.imports]));
  await afterInsert();
}

/** Make a kit component the first element of an empty GUI, in a container that fills the screen. */
export async function spliceSetRootKitUnlocked(module: string, name: string): Promise<void> {
  const component = findKitComponent(state.kits, module, name);
  const activeName = state.roots.find(r => r.filename === state.filename)?.name;
  if (!component || !state.program || !activeName) return;
  const fn = findComponentFn(state.program as Parameters<typeof findComponentFn>[0], activeName);
  const made = fn && guardImportName('UiEntity') ? newKitElement(module, component, true) : null;
  if (!fn || !made) return;
  const jsx = `<UiEntity uiTransform={{ width: '100%', height: '100%' }}>\n  ${made.jsx}\n</UiEntity>`;
  await applySourceEdits(
    mergeEdits([
      ...setReturnJsx(fn as Parameters<typeof setReturnJsx>[0], state.source, jsx),
      ...ensureReactEcsImport(state.program as any, 'UiEntity'),
      ...made.imports,
    ]),
  );
  await afterInsert();
}

/** Set a prop of a kit component; `undefined` removes it, back to the kit's default. */
export async function spliceKitPropUnlocked(
  entityId: number,
  prop: Pick<UiKitProp, 'name' | 'type'>,
  value: unknown,
): Promise<void> {
  const ast = astNodeFor(entityId) as Element | undefined;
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

/** Add a kit's example layout to the scene as a GUI of its own, to edit like any other. */
export async function createRootFromLayoutUnlocked(
  module: string,
  layoutName: string,
): Promise<string | null> {
  const kit = state.kits.find(k => k.module === module);
  const layout = kit?.layouts.find(l => l.name === layoutName);
  const storage = getStorage();
  const parser = getCodeParser();
  if (!layout || !storage || !parser) return null;
  const fail = (why: string) => {
    set({ error: `Can't add ${layout.label}: ${why}` });
    return null;
  };
  let source: string;
  try {
    source = decodeUtf8(await storage.readFile(`node_modules/${module}/${layout.file}`));
  } catch {
    return fail('its file could not be read.');
  }
  const { program, errors } = await parser.parse(layout.file, source);
  const component = { program: program as any, name: layout.name };
  if (errors?.length || !findComponentIdSpan(component.program, component.name)) {
    return fail('this editor can’t read its file.');
  }
  const name = uniqueFileName(layout.name, await takenUiNames());
  const renamed = applyEdits(source, renameOwnName(program as any, layout.name, name));
  const filename = `${UI_DIR}/${name}${TSX}`;
  if (!(await writeToDisk(filename, renamed))) return fail('its file could not be saved.');
  const roots = await refreshRoots();
  await regenerateAggregator(roots);
  await ensureMainWired();
  await loadAndParse(filename, renamed, { persist: false });
  return name;
}
