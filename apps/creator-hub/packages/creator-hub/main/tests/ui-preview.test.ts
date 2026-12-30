import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('electron-log/main', () => ({ default: { error: vi.fn() } }));
vi.mock('../src/modules/node-runtime', () => ({
  resolveNodeRuntime: () => ({ node: process.execPath }),
  getChildEnv: () => process.env,
}));

import { bundle, previewEntry } from '../src/modules/ui-preview';

describe('ui-preview', () => {
  let tmp: string;
  let scene: string;

  beforeAll(() => {
    tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ui-preview-')));
    scene = path.join(tmp, 'scene');
    fs.mkdirSync(path.join(scene, 'src'), { recursive: true });
    fs.writeFileSync(path.join(scene, 'package.json'), '{}');
    fs.writeFileSync(path.join(scene, 'src', 'ui.tsx'), 'export const a = 1');
    fs.writeFileSync(path.join(tmp, 'secret.ts'), 'export const secret = 1');
  });

  afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

  it('should refuse a kit that is not a package name', async () => {
    for (const kit of ['../evil', '/etc', "a'; import 'b", 'a/b/c']) {
      expect(await bundle(scene, { kits: [kit] })).toEqual({
        ok: false,
        error: `Not a package name: ${kit}`,
      });
    }
  });

  it('should refuse a file outside the scene, or of another kind', async () => {
    expect(await bundle(scene, { kits: [], file: '../secret.ts' })).toEqual({
      ok: false,
      error: 'The file is outside the scene',
    });
    expect(await bundle(scene, { kits: [], file: 'package.json' })).toEqual({
      ok: false,
      error: 'Not a TypeScript file',
    });
  });

  it('should report a scene without its packages instead of failing', async () => {
    const result = await bundle(scene, { kits: [], file: 'src/ui.tsx' });

    expect(result).toMatchObject({ ok: false, error: expect.stringContaining('sdk-commands') });
  });

  it('should hand the kits and the file to the sandbox', () => {
    const entry = previewEntry({ kits: ['@a/kit'], file: 'src\\ui.tsx' });

    expect(entry).toContain('import * as kit0 from "@a/kit"');
    expect(entry).toContain('import * as file from "./src/ui.tsx"');
    expect(entry).toContain('kits: { "@a/kit": kit0 }, file: file');
  });
});
