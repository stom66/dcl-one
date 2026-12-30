import type {
  PreviewChild,
  PreviewElement,
  PreviewFileRequest,
  PreviewFileResult,
  PreviewNodesRequest,
  PreviewNodesResult,
  PreviewPlatform,
  RenderedChild,
  RenderedEntity,
} from './types';

export interface PreviewHarness {
  load(code: string, platform: PreviewPlatform): Promise<void>;
  renderNodes(request: PreviewNodesRequest): Promise<PreviewNodesResult>;
  renderFile(request: PreviewFileRequest): Promise<PreviewFileResult>;
}

/**
 * Runs a scene's UI code with the SDK's own react-ecs on an engine of its own, and reads back the
 * UI components it wrote: what the client would be told to draw.
 *
 * The sandbox gets this function as text (`toString()`), so it can use nothing from outside itself.
 */
export function createPreviewHarness(host: any): PreviewHarness {
  const SCREENS = {
    desktop: { width: 1920, height: 1080 },
    mobile: { width: 1600, height: 720 },
  };
  const KEY = /n_(\d+)_/;
  let modules: any;
  let platform: PreviewPlatform = 'desktop';
  let engine: any;
  let components: any;
  let ui: any;
  let rootInstance: any;
  let revision = 0;

  const message = (e: any): string => String((e && e.message) || e).slice(0, 300);

  /** Stands in for the client's `~system/*` modules: every call answers with nothing. */
  const systemModule = () =>
    new Proxy({} as Record<string, unknown>, {
      get(_target, key) {
        if (key === '__esModule') return true;
        if (key === 'then' || typeof key === 'symbol') return undefined;
        if (key === 'getExplorerInformation') {
          return () =>
            Promise.resolve({
              agent: 'preview',
              platform,
              configurations: {},
              supportedModules: [],
            });
        }
        return () => Promise.resolve({ data: [], events: [], entities: [], hasEntities: false });
      },
    });

  const canvasInformation = () => ({
    devicePixelRatio: 1,
    ...SCREENS[platform],
    interactableArea: { top: 0, left: 0, right: 0, bottom: 0 },
    screenInsetArea: { top: 0, left: 0, right: 0, bottom: 0 },
  });

  const start = () => {
    const { ecs, reactEcs, React } = modules;
    engine = ecs.Engine();
    const define = (name: string) => ecs.components[name](engine);
    components = {
      uiTransform: define('UiTransform'),
      uiBackground: define('UiBackground'),
      uiText: define('UiText'),
      uiInput: define('UiInput'),
      uiDropdown: define('UiDropdown'),
    };
    define('UiCanvasInformation').createOrReplace(engine.RootEntity, canvasInformation());
    const noPointer = new Proxy({}, { get: () => () => undefined });
    ui = reactEcs.createReactBasedUiSystem(engine, noPointer);
    // A class, to reach React's tree from its instance.
    class Root extends React.Component {
      constructor(props: unknown) {
        super(props);
        // oxlint-disable-next-line typescript/no-this-alias
        rootInstance = this;
      }
      render() {
        return (this as any).props.children ?? null;
      }
    }
    return Root;
  };

  /** Draw the element and return the top of React's tree for it. */
  const draw = async (element: () => any): Promise<any> => {
    ui?.destroy();
    rootInstance = undefined;
    const Root = start();
    const size = SCREENS[platform];
    ui.setUiRenderer(() => modules.React.createElement(Root, null, element()), {
      virtualWidth: size.width,
      virtualHeight: size.height,
      screenInset: 'none',
    });
    await engine.update(0);
    // Components can set state, and learn their size, on the first pass.
    await engine.update(0);
    let top = rootInstance?._reactInternals;
    while (top?.return) top = top.return;
    const find = (fiber: any): any => {
      for (let f = fiber; f; f = f.sibling) {
        if (f.stateNode === rootInstance) return f;
        const inner = find(f.child);
        if (inner) return inner;
      }
      return undefined;
    };
    return find(top?.stateNode?.current ?? top)?.child;
  };

  const HOST = 5;

  const entityOf = (fiber: any): RenderedEntity => {
    const entity = fiber.stateNode?.entity;
    const out: RenderedEntity = { children: [] };
    for (const name of Object.keys(components)) {
      const value = components[name].getOrNull(entity);
      // The value may hold SDK class instances: only data can leave the sandbox.
      if (value) (out as any)[name] = JSON.parse(JSON.stringify(value));
    }
    return out;
  };

  const load = async (code: string, on: PreviewPlatform) => {
    platform = on;
    host.require = systemModule;
    // The sandboxed worker is where this code is meant to run.
    // oxlint-disable-next-line no-eval
    (0, eval)(code);
    modules = host.__dclUiPreview;
    if (!modules) throw new Error('The preview bundle has no modules');
    const info = modules.ecs.UiCanvasInformation;
    info?.createOrReplace(modules.ecs.engine.RootEntity, canvasInformation());
    // The SDK asks which platform it runs on when it loads, and gets the answer later.
    await new Promise(resolve => setTimeout(resolve, 0));
    for (const kit of Object.values(modules.kits) as any[]) {
      try {
        // Sizes in screen units depend on the platform, which kits read when they are set up.
        kit.SetupUiComponentKit?.({ layers: [] });
      } catch {
        continue;
      }
    }
  };

  const renderNodes = async (request: PreviewNodesRequest): Promise<PreviewNodesResult> => {
    const { React, reactEcs, math, kits } = modules;
    revision++;
    const errors: Record<number, string> = {};
    const known: Record<string, any> = {
      '@dcl/sdk/react-ecs': reactEcs,
      '@dcl/react-ecs': reactEcs,
      '@dcl/sdk/math': math,
      ...kits,
    };
    const scope: Record<string, any> = Object.create(null);
    scope.props = {};
    scope.__el = (type: any, props: any, ...children: any[]) =>
      React.createElement(type, props, ...children);
    scope.__fragment = React.Fragment;
    for (const { local, module, member } of request.imports) {
      const from = known[module];
      if (from) scope[local] = member === undefined ? from : from[member];
    }
    const evaluate = (code: string) =>
      new Function('scope', `with (scope) { return (${code}\n) }`)(scope);
    for (const { name, code } of request.declarations) {
      try {
        scope[name] = evaluate(code);
      } catch {
        continue;
      }
    }

    const kitIds = new Set<number>();
    const typeOf = new Map<number, any>();
    const propsOf = (el: PreviewElement) => {
      const props: Record<string, any> = {};
      for (const { name, code } of el.attrs) {
        try {
          props[name] = evaluate(code);
        } catch (e) {
          // The scene sets it while it runs; the component draws with its default.
          errors[el.id] ??= `${name}: ${message(e)}`;
        }
      }
      if (el.kit) {
        // Kits remember an element's look by its id: a new id is what makes an edit show.
        for (const name of ['id', 'tooltip']) {
          if (typeof props[name] === 'string') props[name] = `${props[name]}~${revision}`;
        }
      }
      return props;
    };
    const placeholder = (id: number) => {
      const Placeholder = () => null;
      typeOf.set(id, Placeholder);
      return React.createElement(Placeholder, { key: `n_${id}_` });
    };

    const build = (guarded: boolean) => {
      const element = (el: PreviewElement): any => {
        let type: any;
        try {
          type = evaluate(el.component);
        } catch (e) {
          errors[el.id] = message(e);
        }
        if (typeof type !== 'function') {
          errors[el.id] ??= `${el.component} is not a component`;
          return placeholder(el.id);
        }
        if (guarded && el.kit && !type.prototype?.isReactComponent) {
          const component = type;
          type = (props: any) => {
            try {
              return component(props);
            } catch (e) {
              errors[el.id] = message(e);
              return null;
            }
          };
        }
        if (el.kit) kitIds.add(el.id);
        typeOf.set(el.id, type);
        const children = el.children.map(child).filter(c => c !== undefined);
        const props = { ...propsOf(el), key: `n_${el.id}_` };
        return React.createElement(type, props, ...children);
      };
      const child = (c: PreviewChild): any => {
        if ('component' in c) return element(c);
        if ('text' in c) return c.text;
        if (c.code !== undefined) {
          try {
            const value = evaluate(c.code);
            if (typeof value === 'string' || typeof value === 'number') return value;
            if (value === null || value === false || value === undefined) return undefined;
          } catch {
            return placeholder(c.id);
          }
        }
        return placeholder(c.id);
      };
      return element(request.root);
    };

    let top: any;
    try {
      const tree = build(false);
      top = await draw(() => tree);
    } catch {
      // One component threw and took the rest with it: contain each one. Not done from the start
      // because some kits look at what their children are.
      typeOf.clear();
      const tree = build(true);
      top = await draw(() => tree);
    }

    const nodes: Record<number, RenderedChild[]> = {};
    const idOf = (fiber: any): number | undefined => {
      const id = Number(KEY.exec(String(fiber.key ?? ''))?.[1] ?? NaN);
      return typeOf.has(id) && fiber.type === typeOf.get(id) ? id : undefined;
    };
    // A kit can wrap a child in an entity that takes the child's key: the inner one is the child.
    const wraps = (fiber: any, id: number): boolean => {
      for (let f = fiber.child; f; f = f.sibling) {
        const inner = idOf(f);
        if (inner === id || (inner === undefined && wraps(f, id))) return true;
      }
      return false;
    };
    const walk = (first: any, out: RenderedChild[]) => {
      for (let fiber = first; fiber; fiber = fiber.sibling) {
        const id = idOf(fiber);
        if (id !== undefined && !wraps(fiber, id)) {
          out.push({ ref: id });
          const own: RenderedChild[] = [];
          walk(fiber.child, own);
          if (kitIds.has(id) && !nodes[id]) nodes[id] = own;
        } else if (fiber.tag === HOST) {
          const entity = entityOf(fiber);
          walk(fiber.child, entity.children);
          out.push(entity);
        } else {
          walk(fiber.child, out);
        }
      }
    };
    walk(top, []);
    return { nodes, errors };
  };

  const readTree = (first: any): RenderedChild[] => {
    const out: RenderedChild[] = [];
    for (let fiber = first; fiber; fiber = fiber.sibling) {
      if (fiber.tag === HOST) {
        const entity = entityOf(fiber);
        entity.children = readTree(fiber.child);
        out.push(entity);
      } else {
        out.push(...readTree(fiber.child));
      }
    }
    return out;
  };

  const YGD_NONE = 1;
  const drawsSomething = (tree: RenderedChild[]): boolean =>
    tree.some(c => {
      if ('ref' in c || c.uiTransform?.display === YGD_NONE) return false;
      return !!c.uiText || !!c.uiBackground || !!c.uiInput || drawsSomething(c.children);
    });

  const renderFile = async (request: PreviewFileRequest): Promise<PreviewFileResult> => {
    const { React, file, reactEcs, kits } = modules;
    const isLayer = (v: any) => !!v && typeof v === 'object' && typeof v.render === 'function';
    const isLayerClass = (v: any) =>
      typeof v === 'function' && typeof v.prototype?.render === 'function';
    const names = Object.keys(file ?? {}).filter(name => {
      const value = file[name];
      if (isLayer(value) || isLayerClass(value)) return true;
      return typeof value === 'function' && /^[A-Z]/.test(name) && value.length <= 1;
    });
    // `default` is usually one of the named exports again.
    const exports = names.filter(
      n => n !== 'default' || !names.some(m => m !== n && file[m] === file[n]),
    );

    const centred = (layer: any, content: any) => {
      const zones = (Object.values(kits) as any[]).map(k => k.ZoneType?.Default);
      if (layer.zone === undefined || !zones.includes(layer.zone)) return content;
      return React.createElement(
        reactEcs.UiEntity,
        {
          uiTransform: {
            width: '100%',
            height: '100%',
            positionType: 'absolute',
            position: { top: 0, left: 0 },
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
          },
        },
        content,
      );
    };
    const quietly = (fn: () => void) => {
      try {
        fn();
      } catch {
        return;
      }
    };
    const drawExport = async (name: string): Promise<RenderedChild[]> => {
      const value = file[name];
      if (!isLayer(value) && !isLayerClass(value)) {
        return readTree(await draw(() => React.createElement(value, {})));
      }
      const layer = isLayer(value) ? value : new value();
      quietly(() => layer.visibility?.show?.(0));
      const render = async () => readTree(await draw(() => centred(layer, layer.render())));
      const tree = await render();
      if (drawsSomething(tree)) return tree;
      // It waits for the scene to open it.
      quietly(() => layer.show?.(0));
      quietly(() => value.show?.(0));
      return render();
    };

    let error: string | undefined;
    const wanted = request.exportName;
    const candidates = wanted !== undefined && exports.includes(wanted) ? [wanted] : exports;
    let shown: string | null = null;
    let tree: RenderedChild[] = [];
    for (const name of candidates) {
      try {
        const drawn = await drawExport(name);
        shown ??= name;
        if (!drawsSomething(drawn)) continue;
        return { exports, shown: name, tree: drawn };
      } catch (e) {
        error ??= `${name}: ${message(e)}`;
      }
    }
    tree = [];
    return { exports, shown: shown ?? candidates[0] ?? null, tree, error };
  };

  return { load, renderNodes, renderFile };
}
