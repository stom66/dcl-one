/**
 * UI kits: npm packages of react-ecs components a scene has installed. A kit says so in its
 * `package.json` (`"dclUiKit": "./ui-kit.json"`); the manifest that field names lists the components
 * with their props, and the example layouts. The format is described in `docs/UIDesigner.md`.
 *
 * @module
 */
import type { Storage } from '../../../lib/logic/storage/types';
import { isValidIdentifier } from '../../../lib/sdk/operations/validators';

export type UiKitPropType =
  | 'string'
  | 'number'
  | 'boolean'
  | 'enum'
  | 'color'
  /** A number, or text such as `'50%'` or `'auto'`. */
  | 'size'
  | 'callback'
  /** Anything else, such as a list of items: shown, and edited in the code. */
  | 'code';

const PROP_TYPES = new Set<string>([
  'string',
  'number',
  'boolean',
  'enum',
  'color',
  'size',
  'callback',
  'code',
]);

export interface UiKitProp {
  name: string;
  type: UiKitPropType;
  description?: string;
  /** The values of an `enum`. */
  options?: (string | number)[];
  required?: boolean;
  /** Shown first; the others are folded away. */
  common?: boolean;
}

export interface UiKitComponent {
  name: string;
  label: string;
  category: string;
  description?: string;
  /** The element a drop adds. `{id}` becomes an id the file doesn't have yet. */
  template: string;
  /** Whether other elements can go inside it. */
  children: boolean;
  props: UiKitProp[];
}

export interface UiKitLayout {
  /** The component the layout's file exports. */
  name: string;
  label: string;
  description?: string;
  /** Path of its `.tsx`, from the package's folder. */
  file: string;
}

export interface UiKit {
  /** The npm name its components are imported from. */
  module: string;
  version: string;
  label: string;
  components: UiKitComponent[];
  layouts: UiKitLayout[];
  /** The function to call once at the start, with `{ theme }` when the scene has one. */
  setup?: string;
}

/** Known by name, for its versions from before it had a manifest. */
export const DUCK_KIT = '@stom66/dcl-ui-component-kit';

const str = (v: unknown): string | undefined => (typeof v === 'string' && v ? v : undefined);
const list = (v: unknown): Record<string, unknown>[] =>
  Array.isArray(v) ? v.filter(x => !!x && typeof x === 'object') : [];

/** A path of the package's own, with no way out of its folder. */
const ownPath = (v: unknown): string | undefined => {
  const path = str(v)?.replace(/^\.\//, '');
  if (!path || path.startsWith('/') || /[\\:]/.test(path)) return undefined;
  return path.split('/').includes('..') ? undefined : path;
};

function readProp(raw: Record<string, unknown>): UiKitProp | null {
  const name = str(raw.name);
  if (!name || !isValidIdentifier(name)) return null;
  const options = Array.isArray(raw.options)
    ? raw.options.filter(o => typeof o === 'string' || typeof o === 'number')
    : undefined;
  const type = PROP_TYPES.has(String(raw.type)) ? (raw.type as UiKitPropType) : 'code';
  return {
    name,
    type: type === 'enum' && !options?.length ? 'code' : type,
    description: str(raw.description),
    options,
    required: raw.required === true,
    common: raw.common === true,
  };
}

/** Read a manifest, leaving out the entries that make no sense: a newer kit may have more than this editor knows. */
export function readUiKitManifest(module: string, version: string, manifest: unknown): UiKit {
  const m = (manifest && typeof manifest === 'object' ? manifest : {}) as Record<string, unknown>;
  const components = list(m.components).flatMap(raw => {
    const name = str(raw.name);
    if (!name || !isValidIdentifier(name)) return [];
    const template = str(raw.template) ?? `<${name} />`;
    // The import is made for this name, so the element has to use it.
    if (!new RegExp(`^<${name}[\\s/>]`).test(template)) return [];
    return [
      {
        name,
        label: str(raw.label) ?? name,
        category: str(raw.category) ?? 'Components',
        description: str(raw.description),
        template,
        children: raw.children === true,
        props: list(raw.props).flatMap(p => readProp(p) ?? []),
      },
    ];
  });
  const layouts = list(m.layouts).flatMap(raw => {
    const name = str(raw.name);
    const file = ownPath(raw.file);
    if (!name || !isValidIdentifier(name) || !file?.endsWith('.tsx')) return [];
    return [{ name, file, label: str(raw.label) ?? name, description: str(raw.description) }];
  });
  const setup = str(m.setup);
  return {
    module,
    version,
    label: str(m.name) ?? module,
    components,
    layouts,
    ...(setup && isValidIdentifier(setup) ? { setup } : {}),
  };
}

async function readJson(storage: Storage, path: string): Promise<Record<string, unknown> | null> {
  try {
    const text = new TextDecoder().decode((await storage.readFile(path)) as unknown as Uint8Array);
    const value = JSON.parse(text) as unknown;
    return value && typeof value === 'object' ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** The UI kits among the scene's dependencies that are installed. */
export async function discoverUiKits(storage: Storage): Promise<UiKit[]> {
  const scene = await readJson(storage, 'package.json');
  const names = new Set([
    ...Object.keys((scene?.dependencies as object | undefined) ?? {}),
    ...Object.keys((scene?.devDependencies as object | undefined) ?? {}),
  ]);
  const kits: UiKit[] = [];
  for (const name of [...names].sort()) {
    // The SDK's own packages have no kits, and every scene has them.
    if (name.startsWith('@dcl/') || !/^(@[\w.~-]+\/)?[\w.~-]+$/.test(name)) continue;
    const dir = `node_modules/${name}`;
    const pkg = await readJson(storage, `${dir}/package.json`);
    if (!pkg) continue;
    const path = ownPath(pkg.dclUiKit);
    // DUCK had no manifest before 0.8.0; its components can still be drawn.
    if (!path && name !== DUCK_KIT) continue;
    const manifest = path ? await readJson(storage, `${dir}/${path}`) : null;
    const kit = readUiKitManifest(name, str(pkg.version) ?? '', manifest);
    kits.push(kit.label === name && name === DUCK_KIT ? { ...kit, label: 'DUCK' } : kit);
  }
  return kits;
}

/** Whether the source imports from the npm package `module` itself. */
export const importsModule = (source: string, module: string): boolean =>
  source.includes(`from '${module}'`) || source.includes(`from "${module}"`);

export const uiKitsKey = (kits: readonly UiKit[]): string =>
  kits.map(k => `${k.module}@${k.version}:${k.components.length}:${k.layouts.length}`).join('|');

export function findKitComponent(
  kits: readonly UiKit[],
  module: string,
  name: string,
): UiKitComponent | undefined {
  return kits.find(k => k.module === module)?.components.find(c => c.name === name);
}

/** The template with an id no other element of the file has. */
export function kitElementJsx(component: UiKitComponent, source: string): string {
  if (!component.template.includes('{id}')) return component.template;
  const base = component.name[0].toLowerCase() + component.name.slice(1);
  let n = 1;
  while (source.includes(`${base}${n}`)) n++;
  return component.template.replaceAll('{id}', `${base}${n}`);
}
