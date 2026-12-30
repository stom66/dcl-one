import { spawn } from 'node:child_process';
import path from 'node:path';
import log from 'electron-log/main';

import { resolveWithin } from '/shared/resolve-within';
import type { UiPreviewBundle, UiPreviewRequest } from '/shared/types/ui-preview';

import { getChildEnv, resolveNodeRuntime } from './node-runtime';

const TIMEOUT_MS = 60_000;
const PACKAGE_NAME = /^(@[a-z0-9~-][a-z0-9._~-]*\/)?[a-z0-9~-][a-z0-9._~-]*$/;

/** The global the inspector's preview sandbox reads the bundle's modules from. */
const PREVIEW_GLOBAL = '__dclUiPreview';

/**
 * Bundles with the scene's own esbuild and SDK, the way `sdk-commands` builds the scene. It runs
 * in a child process because esbuild is the scene's, not the app's: a scene can pin any version.
 */
const BUNDLER = `
const { createRequire } = require('module');
const fs = require('fs');
const path = require('path');
let input = '';
process.stdin.on('data', chunk => (input += chunk));
process.stdin.on('end', async () => {
  const reply = result => process.stdout.write(JSON.stringify(result));
  try {
    const { root, entry } = JSON.parse(input);
    const scene = createRequire(path.join(root, 'package.json'));
    const commands = createRequire(scene.resolve('@dcl/sdk-commands/package.json'));
    const sdkPackage = scene.resolve('@dcl/sdk/package.json');
    const sdk = createRequire(sdkPackage);
    const first = (name, ...from) => {
      for (const r of from) {
        try { return r.resolve(name); } catch {}
      }
      throw new Error('Cannot find ' + name + ' in the scene');
    };
    const reactEcs = createRequire(first('@dcl/react-ecs/package.json', sdk, scene));
    const tsconfig = path.join(root, 'tsconfig.json');
    const result = await commands('esbuild').build({
      stdin: { contents: entry, resolveDir: root, sourcefile: 'ui-preview.ts', loader: 'ts' },
      absWorkingDir: root,
      bundle: true,
      write: false,
      platform: 'browser',
      format: 'iife',
      target: 'es2020',
      logLevel: 'silent',
      external: ['~system/*'],
      alias: {
        react: path.dirname(first('react/package.json', scene, reactEcs, sdk)),
        '@dcl/sdk': path.dirname(sdkPackage),
        '@dcl/ecs': path.dirname(first('@dcl/ecs/package.json', sdk, scene)),
      },
      define: {
        document: 'undefined',
        window: 'undefined',
        DEBUG: 'true',
        'globalThis.DEBUG': 'true',
        'process.env.NODE_ENV': '"production"',
        DCL_MAX_COMPOSITE_ENTITY: '0',
      },
      loader: { '.composite': 'empty' },
      ...(fs.existsSync(tsconfig) ? { tsconfig } : {}),
    });
    reply({ ok: true, code: result.outputFiles[0].text });
  } catch (error) {
    const first = error && error.errors && error.errors[0];
    const at = first && first.location ? first.location.file + ':' + first.location.line + ': ' : '';
    reply({ ok: false, error: first ? at + first.text : String((error && error.message) || error) });
  }
});
`;

/** The source of the bundle's entry: it hands the SDK, the kits and the scene file to the sandbox. */
export function previewEntry({ kits, file }: UiPreviewRequest): string {
  const kitImports = kits.map((kit, i) => `import * as kit${i} from ${JSON.stringify(kit)}`);
  const kitEntries = kits.map((kit, i) => `${JSON.stringify(kit)}: kit${i}`);
  return [
    `import * as React from 'react'`,
    `import * as reactEcs from '@dcl/sdk/react-ecs'`,
    `import * as ecs from '@dcl/sdk/ecs'`,
    `import * as math from '@dcl/sdk/math'`,
    ...kitImports,
    ...(file ? [`import * as file from ${JSON.stringify(`./${file.replace(/\\/g, '/')}`)}`] : []),
    `;(globalThis as any).${PREVIEW_GLOBAL} = { React, reactEcs, ecs, math, kits: { ${kitEntries.join(', ')} }, file: ${file ? 'file' : 'undefined'} }`,
  ].join('\n');
}

function runBundler(root: string, entry: string): Promise<UiPreviewBundle> {
  const runtime = resolveNodeRuntime();
  return new Promise(resolve => {
    const child = spawn(runtime.node, ['-e', BUNDLER], {
      cwd: root,
      env: getChildEnv(runtime) as NodeJS.ProcessEnv,
      windowsHide: true,
    });
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    const fail = (error: string) => resolve({ ok: false, error });
    const timer = setTimeout(() => {
      child.kill();
      fail('Building the preview took too long');
    }, TIMEOUT_MS);
    child.stdout.on('data', chunk => out.push(chunk));
    child.stderr.on('data', chunk => err.push(chunk));
    child.on('error', error => {
      clearTimeout(timer);
      fail(error.message);
    });
    child.on('close', () => {
      clearTimeout(timer);
      try {
        resolve(JSON.parse(Buffer.concat(out).toString('utf8')) as UiPreviewBundle);
      } catch {
        log.error(`[UiPreview] The bundler failed: ${Buffer.concat(err).toString('utf8')}`);
        fail('The preview could not be built');
      }
    });
    // A child that dies early closes its stdin; 'close' reports it.
    child.stdin.on('error', () => undefined);
    child.stdin.end(JSON.stringify({ root, entry }));
  });
}

/** Bundle the scene's UI kits, and one of its files, for the inspector to render in its sandbox. */
export async function bundle(
  projectPath: string,
  request: UiPreviewRequest,
): Promise<UiPreviewBundle> {
  const root = path.resolve(projectPath);
  const kits = [...new Set(request.kits)];
  const badKit = kits.find(kit => !PACKAGE_NAME.test(kit));
  if (badKit !== undefined) return { ok: false, error: `Not a package name: ${badKit}` };
  let file: string | undefined;
  if (request.file !== undefined) {
    if (!/\.tsx?$/.test(request.file)) return { ok: false, error: 'Not a TypeScript file' };
    try {
      file = path.relative(root, await resolveWithin(root, request.file));
    } catch {
      return { ok: false, error: 'The file is outside the scene' };
    }
  }
  return runBundler(root, previewEntry({ kits, file }));
}
