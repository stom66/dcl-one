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
    fs.mkdirSync(scene);
    fs.writeFileSync(path.join(scene, 'package.json'), '{}');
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

  it('should report a scene without its packages instead of failing', async () => {
    const result = await bundle(scene, { kits: [] });

    expect(result).toMatchObject({ ok: false, error: expect.stringContaining('sdk-commands') });
  });

  it('should hand the kits to the sandbox', () => {
    const entry = previewEntry({ kits: ['@a/kit'] });

    expect(entry).toContain('import * as kit0 from "@a/kit"');
    expect(entry).toContain('kits: { "@a/kit": kit0 }');
  });
});
