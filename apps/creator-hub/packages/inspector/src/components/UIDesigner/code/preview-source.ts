/**
 * Turns the open file into what the preview sandbox renders (`lib/logic/ui-preview`): its tree of
 * elements with each prop as plain JavaScript, plus the names those props may use. Only kit
 * components are drawn from the result; the rest of the tree is there because kits lay out, and
 * sometimes look at, their children.
 *
 * @module
 */
import type {
  PreviewChild,
  PreviewElement,
  PreviewNodesRequest,
} from '../../../lib/logic/ui-preview/types';
import type { DeviceKind } from '../shared/safe-areas';
import { unparen } from './ast-utils';
import type { AnyNode } from './parse-eval';
import type { CodeUINode, ParsedUI } from './types';

type Replacement = { start: number; end: number; text: string };

const TYPE_ONLY_KEYS = new Set([
  'typeAnnotation',
  'typeArguments',
  'typeParameters',
  'returnType',
  'superTypeArguments',
]);

const jsxName = (name: AnyNode): string =>
  name.type === 'JSXMemberExpression'
    ? `${jsxName(name.object)}.${name.property.name}`
    : String(name.name);

/** JSX drops the line breaks and indentation around text, and joins the lines with a space. */
function jsxText(raw: string): string {
  const lines = raw.split(/\r?\n/);
  return lines
    .map((line, i) => {
      let text = line;
      if (i > 0) text = text.replace(/^[ \t]+/, '');
      if (i < lines.length - 1) text = text.replace(/[ \t]+$/, '');
      return text;
    })
    .filter(Boolean)
    .join(' ');
}

/** The source of `node` as JavaScript: types are dropped, and JSX becomes calls to `__el`. */
export function toJavaScript(node: AnyNode, source: string): string {
  const out: Replacement[] = [];
  const collect = (n: any): void => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) {
      for (const item of n) collect(item);
      return;
    }
    const swap = (text: string) => out.push({ start: n.start, end: n.end, text });
    switch (n.type) {
      case 'JSXElement':
      case 'JSXFragment':
        swap(elementCall(n, source));
        return;
      case 'TSAsExpression':
      case 'TSSatisfiesExpression':
      case 'TSNonNullExpression':
      case 'TSTypeAssertion':
      case 'TSInstantiationExpression':
        swap(`(${toJavaScript(n.expression, source)})`);
        return;
    }
    if (typeof n.type === 'string' && n.type.startsWith('TS')) {
      swap('');
      return;
    }
    // `(value?: string)`: the mark isn't part of the annotation.
    if (n.type === 'Identifier' && n.optional) {
      swap(n.name);
      return;
    }
    for (const key of Object.keys(n)) {
      if (key === 'type' || key === 'start' || key === 'end') continue;
      const value = n[key];
      if (TYPE_ONLY_KEYS.has(key)) {
        if (value && typeof value.start === 'number')
          out.push({ start: value.start, end: value.end, text: '' });
        continue;
      }
      collect(value);
    }
  };
  collect(node);
  out.sort((a, b) => a.start - b.start);
  let text = '';
  let at = node.start as number;
  for (const r of out) {
    if (r.start < at) continue;
    text += source.slice(at, r.start) + r.text;
    at = r.end;
  }
  return text + source.slice(at, node.end);
}

function attributeCode(attr: AnyNode, source: string): string {
  const value = attr.value as AnyNode | null;
  if (value == null) return 'true';
  if (value.type === 'Literal') return JSON.stringify(value.value);
  return toJavaScript(value.type === 'JSXExpressionContainer' ? value.expression : value, source);
}

function elementCall(el: AnyNode, source: string): string {
  const fragment = el.type === 'JSXFragment';
  const props = ((el.openingElement?.attributes ?? []) as AnyNode[]).map(a =>
    a.type === 'JSXSpreadAttribute'
      ? `...(${toJavaScript(a.argument, source)})`
      : `${JSON.stringify(jsxAttributeName(a))}: ${attributeCode(a, source)}`,
  );
  const children = ((el.children ?? []) as AnyNode[]).flatMap(c => {
    if (c.type === 'JSXText') {
      const text = jsxText(String(c.value ?? ''));
      return text ? [JSON.stringify(text)] : [];
    }
    if (c.type === 'JSXExpressionContainer') {
      return c.expression.type === 'JSXEmptyExpression' ? [] : [toJavaScript(c.expression, source)];
    }
    return [elementCall(c, source)];
  });
  const type = fragment ? '__fragment' : jsxName(el.openingElement.name);
  return `__el(${[type, `{ ${props.join(', ')} }`, ...children].join(', ')})`;
}

const jsxAttributeName = (attr: AnyNode): string =>
  attr.name.type === 'JSXNamespacedName'
    ? `${attr.name.namespace.name}:${attr.name.name.name}`
    : String(attr.name.name);

const hasKit = (node: CodeUINode, platform: DeviceKind): boolean =>
  !!node.kit ||
  node.children.some(c => (!c.platform || c.platform === platform) && hasKit(c, platform));

function previewImports(program: AnyNode): PreviewNodesRequest['imports'] {
  const out: PreviewNodesRequest['imports'] = [];
  for (const stmt of (program.body ?? []) as AnyNode[]) {
    if (stmt.type !== 'ImportDeclaration' || stmt.importKind === 'type') continue;
    for (const s of (stmt.specifiers ?? []) as AnyNode[]) {
      if (s.importKind === 'type') continue;
      const base = { local: String(s.local.name), module: String(stmt.source.value) };
      if (s.type === 'ImportNamespaceSpecifier') out.push(base);
      else if (s.type === 'ImportDefaultSpecifier') out.push({ ...base, member: 'default' });
      else out.push({ ...base, member: String(s.imported.name ?? s.imported.value) });
    }
  }
  return out;
}

function previewDeclarations(
  program: AnyNode,
  source: string,
): PreviewNodesRequest['declarations'] {
  const out: PreviewNodesRequest['declarations'] = [];
  for (const stmt of (program.body ?? []) as AnyNode[]) {
    const decl = (stmt.type === 'ExportNamedDeclaration' && stmt.declaration) || stmt;
    if (decl.type === 'FunctionDeclaration' && decl.id) {
      out.push({ name: decl.id.name, code: toJavaScript(decl, source) });
    } else if (decl.type === 'VariableDeclaration' && !decl.declare) {
      for (const d of decl.declarations as AnyNode[]) {
        if (d.id.type !== 'Identifier' || !d.init) continue;
        out.push({ name: d.id.name, code: toJavaScript(d.init, source) });
      }
    }
  }
  return out;
}

/** What to render to draw the file's kit components; null when it has none on this platform. */
export function buildPreviewRequest(
  parsed: ParsedUI,
  program: unknown,
  source: string,
  platform: DeviceKind,
): PreviewNodesRequest | null {
  if (!hasKit(parsed.root, platform)) return null;

  const idOf = (node: CodeUINode) => node.entity as unknown as number;
  const convert = (node: CodeUINode): PreviewChild | null => {
    if (node.platformVariant) {
      const branch = node.children.find(c => c.platform === platform);
      return branch ? convert(branch) : null;
    }
    const ast = parsed.astNodes.get(idOf(node)) as AnyNode;
    if (node.componentRef) return { id: idOf(node) };
    if (node.opaque) {
      if (ast.type !== 'JSXExpressionContainer') return { id: idOf(node) };
      if (ast.expression.type === 'JSXEmptyExpression') return null;
      return { id: idOf(node), code: toJavaScript(unparen(ast.expression), source) };
    }
    return element(node, ast);
  };
  const element = (node: CodeUINode, ast: AnyNode): PreviewElement => {
    const bySpan = new Map(node.children.map(c => [c.span[0], c]));
    const children = ((ast.children ?? []) as AnyNode[]).flatMap((c): PreviewChild[] => {
      if (c.type === 'JSXText') {
        const text = jsxText(String(c.value ?? ''));
        return text ? [{ text }] : [];
      }
      const child = bySpan.get(c.start);
      const converted = child ? convert(child) : null;
      return converted ? [converted] : [];
    });
    const attrs = (ast.openingElement.attributes as AnyNode[]).flatMap(a =>
      a.type === 'JSXAttribute'
        ? [{ name: jsxAttributeName(a), code: attributeCode(a, source) }]
        : [],
    );
    return {
      id: idOf(node),
      component: jsxName(ast.openingElement.name),
      attrs,
      ...(node.kit ? { kit: true } : {}),
      children,
    };
  };

  const root = convert(parsed.root);
  if (!root || !('component' in root)) return null;
  const ast = program as AnyNode;
  return {
    root,
    imports: previewImports(ast),
    declarations: previewDeclarations(ast, source),
  };
}
