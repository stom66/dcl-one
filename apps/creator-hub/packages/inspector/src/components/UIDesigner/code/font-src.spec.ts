import { parseSync } from 'oxc-parser';
import { describe, expect, it } from 'vitest';

import { sceneFontFamily } from '../../../lib/scene-fonts';
import { nodeStyle } from '../Canvas/node-style';
import { applyEdits, setAttribute } from './emit-adapter';
import { codeToUINodes } from './parse-adapter';

const FONT = 'assets/fonts/Lobster-Regular.ttf';

const parse = (jsx: string) => {
  const source = `export function S() {\n  return ${jsx}\n}`;
  const parsed = codeToUINodes(parseSync('S.tsx', source).program as any, source)!;
  return { source, parsed };
};

describe('when an element has a fontSrc', () => {
  it.each([
    [`<Label value="Hi" fontSrc="${FONT}" />`, 'uiText'],
    [`<Button value="Hi" fontSrc="${FONT}" />`, 'uiText'],
    [`<Input placeholder="Hi" fontSrc="${FONT}" />`, 'uiInput'],
    [`<Dropdown options={['Hi']} fontSrc="${FONT}" />`, 'uiDropdown'],
  ] as const)('should read it from %s and draw with it', (jsx, field) => {
    const { root } = parse(jsx).parsed;
    expect(root[field]).toMatchObject({ fontSrc: FONT });
    expect(nodeStyle(root).fontFamily).toBe(`"${sceneFontFamily(FONT)}", sans-serif`);
  });

  it('should keep the font the element falls back to', () => {
    const { root } = parse(`<Label value="Hi" font="serif" fontSrc="${FONT}" />`).parsed;
    expect(nodeStyle(root).fontFamily).toMatch(/, serif$/);
  });

  it('should draw the fallback for a value that is not a font file', () => {
    const { root } = parse('<Label value="Hi" font="serif" fontSrc="Lobster" />').parsed;
    expect(nodeStyle(root).fontFamily).toBe('serif');
  });

  it('should write it as an attribute the editor reads back', () => {
    const { source, parsed } = parse('<Label value="Hi" />');
    const ast = parsed.astNodes.get(parsed.root.entity as unknown as number) as any;
    const next = applyEdits(source, setAttribute(ast, 'fontSrc', FONT));
    expect(next).toContain(`fontSrc="${FONT}"`);
  });
});
