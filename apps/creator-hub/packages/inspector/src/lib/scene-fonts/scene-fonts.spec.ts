import { describe, expect, it } from 'vitest';

import { listFontFiles } from '.';

describe('when listing the font files of a scene', () => {
  const tree: Record<string, { name: string; isDirectory: boolean }[]> = {
    assets: [
      { name: 'fonts', isDirectory: true },
      { name: 'Title.TTF', isDirectory: false },
      { name: '.hidden', isDirectory: true },
      { name: 'broken', isDirectory: true },
    ],
    'assets/fonts': [
      { name: 'Lobster-Regular.ttf', isDirectory: false },
      { name: 'Lobster-LICENSE.txt', isDirectory: false },
    ],
    'assets/.hidden': [{ name: 'x.ttf', isDirectory: false }],
  };
  const list = async (path: string) => {
    if (!tree[path]) throw new Error('not found');
    return tree[path];
  };

  it('should find the .ttf files in every visible folder that can be read', async () => {
    expect(await listFontFiles({ list })).toEqual([
      'assets/fonts/Lobster-Regular.ttf',
      'assets/Title.TTF',
    ]);
  });
});
