import { describe, expect, it } from 'vitest';

import { buildFileTree } from './file-tree';

describe('buildFileTree', () => {
  it('nests folders and joins the ones that only hold a folder', () => {
    const [tree, ...rest] = buildFileTree([
      'src/client/ui/menus.tsx',
      'src/client/ui/layouts/ui.hud.tsx',
      'src/feedback/lib/ui.tsx',
    ]);
    expect(rest).toEqual([]);
    expect(tree.label).toBe('src');
    expect(tree.folders.map(f => f.label)).toEqual(['client/ui', 'feedback/lib']);
    expect(tree.folders[0]).toMatchObject({
      path: 'src/client/ui',
      files: ['src/client/ui/menus.tsx'],
      folders: [{ label: 'layouts', files: ['src/client/ui/layouts/ui.hud.tsx'] }],
    });
  });

  it('is empty without files', () => {
    expect(buildFileTree([])).toEqual([]);
  });
});
