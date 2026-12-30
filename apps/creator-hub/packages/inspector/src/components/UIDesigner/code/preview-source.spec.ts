import { parseSync } from 'oxc-parser';
import { describe, expect, it } from 'vitest';

import { codeToUINodes } from './parse-adapter';
import { buildPreviewRequest, toJavaScript } from './preview-source';

const js = (code: string) => {
  const { program } = parseSync('a.tsx', code);
  return toJavaScript(program as any, code);
};

const request = (body: string, head = '') => {
  const source = `import ReactEcs, { UiEntity } from '@dcl/sdk/react-ecs'
import { Bar } from 'demo-kit'
import type { State } from './types'
${head}
export function Hud() {
  return ${body}
}
`;
  const { program } = parseSync('Hud.tsx', source);
  const parsed = codeToUINodes(program as any, source, { kitModules: ['demo-kit'] })!;
  return buildPreviewRequest(parsed, program, source, 'desktop');
};

describe('when turning code into JavaScript', () => {
  it('should drop the types', () => {
    const code = js('const f = (a?: string, b: number = 1): string => (a as string)! + b');

    expect(parseSync('a.js', code).errors).toEqual([]);
    expect(new Function(`${code}; return f('x')`)()).toBe('x1');
  });

  it('should turn JSX into calls', () => {
    const code = js('const a = <Bar id="x" on {...rest}>hi {1 + 1}<B.C /></Bar>');

    expect(code).toContain(
      '__el(Bar, { "id": "x", "on": true, ...(rest) }, "hi ", 1 + 1, __el(B.C, {  }))',
    );
    expect(parseSync('a.js', code).errors).toEqual([]);
  });
});

describe('when building the request for the sandbox', () => {
  it('should be null for a file without kit components', () => {
    expect(request('<UiEntity />')).toBeNull();
  });

  it('should hold the tree, the value imports and the declarations', () => {
    const result = request(
      '<UiEntity><Bar value={state.n} /></UiEntity>',
      'const state: State = { n: 3 }',
    );

    expect(result?.root).toMatchObject({
      component: 'UiEntity',
      children: [{ component: 'Bar', kit: true, attrs: [{ name: 'value', code: 'state.n' }] }],
    });
    expect(result?.imports.map(i => i.local)).toEqual(['ReactEcs', 'UiEntity', 'Bar']);
    expect(result?.declarations).toContainEqual({ name: 'state', code: '{ n: 3 }' });
  });
});
