import { describe, expect, it } from 'vitest';

import { createInMemoryStorage } from '../../../lib/logic/storage/in-memory';
import {
  discoverUiKits,
  DUCK_KIT,
  kitElementJsx,
  readUiKitManifest,
  type UiKitComponent,
} from './ui-kits';

const json = (value: unknown) => Buffer.from(JSON.stringify(value));

const MANIFEST = {
  name: 'Demo',
  setup: 'mountDemo',
  components: [
    { name: 'Bar', template: '<Bar id="{id}" />', props: [{ name: 'value', type: 'number' }] },
  ],
  layouts: [{ name: 'Hud', file: './layouts/Hud.tsx' }],
};

describe('when reading a kit manifest', () => {
  it('should fill in what the manifest leaves out', () => {
    const kit = readUiKitManifest('demo', '1.0.0', MANIFEST);

    expect(kit).toMatchObject({ module: 'demo', label: 'Demo', setup: 'mountDemo' });
    expect(kit.components[0]).toMatchObject({
      label: 'Bar',
      category: 'Components',
      children: false,
      props: [{ name: 'value', type: 'number', required: false, common: false }],
    });
    expect(kit.layouts).toEqual([
      { name: 'Hud', file: 'layouts/Hud.tsx', label: 'Hud', description: undefined },
    ]);
  });

  it('should leave out entries it cannot use', () => {
    const kit = readUiKitManifest('demo', '1', {
      setup: 'not a name',
      components: [
        { name: 'no-name' },
        { name: 'Other', template: '<Bar />' },
        null,
        {
          name: 'Ok',
          props: [{ name: 'a-b' }, { name: 'x', type: 'future' }, { name: 'e', type: 'enum' }],
        },
      ],
      layouts: [
        { name: 'Up', file: '../../src/index.tsx' },
        { name: 'Abs', file: '/etc/a.tsx' },
        { name: 'Js', file: 'a.js' },
      ],
    });

    expect(kit.components.map(c => c.name)).toEqual(['Ok']);
    expect(kit.components[0].props.map(p => [p.name, p.type])).toEqual([
      ['x', 'code'],
      ['e', 'code'],
    ]);
    expect(kit.layouts).toEqual([]);
    expect(kit.setup).toBeUndefined();
  });

  it.each([undefined, null, 'text', [], { components: 'no' }])('should survive %j', value => {
    expect(readUiKitManifest('demo', '1', value)).toMatchObject({ components: [], layouts: [] });
  });
});

describe('when looking for the kits of a scene', () => {
  it('should find the installed dependencies that name a manifest', async () => {
    const storage = createInMemoryStorage({
      'package.json': json({ dependencies: { demo: '1', plain: '1', gone: '1' } }),
      'node_modules/demo/package.json': json({ version: '1.2.3', dclUiKit: './ui-kit.json' }),
      'node_modules/demo/ui-kit.json': json(MANIFEST),
      'node_modules/plain/package.json': json({ version: '1.0.0' }),
    });

    const kits = await discoverUiKits(storage);

    expect(kits.map(k => [k.module, k.version, k.components.length])).toEqual([
      ['demo', '1.2.3', 1],
    ]);
  });

  it('should list a DUCK from before it had a manifest, with no components', async () => {
    const storage = createInMemoryStorage({
      'package.json': json({ dependencies: { [DUCK_KIT]: '0.7.0' } }),
      [`node_modules/${DUCK_KIT}/package.json`]: json({ version: '0.7.0' }),
    });

    expect(await discoverUiKits(storage)).toMatchObject([{ label: 'DUCK', components: [] }]);
  });

  it('should find none in a scene without a package.json', async () => {
    expect(await discoverUiKits(createInMemoryStorage())).toEqual([]);
  });
});

describe('when making the element of a component', () => {
  it('should use an id the file does not have', () => {
    const bar = { name: 'Bar', template: '<Bar id="{id}" />' } as UiKitComponent;

    expect(kitElementJsx(bar, '')).toBe('<Bar id="bar1" />');
    expect(kitElementJsx(bar, '<Bar id="bar1" /><Bar id="bar2" />')).toBe('<Bar id="bar3" />');
  });
});
