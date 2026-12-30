import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

import type { CodeUINode, ComponentRefProp } from '../../code/types';
import { KitPropsPanel } from './KitPropsPanel';

const mocks = vi.hoisted(() => ({ spliceKitProp: vi.fn(), kits: [] as unknown[] }));

vi.mock('../../code/store', () => ({
  spliceKitProp: mocks.spliceKitProp,
  useCodeState: () => ({ kits: mocks.kits }),
}));
vi.mock('../PropertyPanel/BindableSubField', () => ({
  BindableSubField: ({ children, bound }: { children: React.ReactNode; bound?: string }) =>
    bound ? <code>{bound}</code> : <>{children}</>,
}));
vi.mock('../PropertyPanel/CallbackField', () => ({
  CallbackField: ({ bound }: { bound?: string }) => <code>{bound ?? 'no handler'}</code>,
}));

const prop = (name: string, type: string, more = {}) => ({ name, type, common: true, ...more });
const node = (props: Partial<ComponentRefProp>[]) =>
  ({ entity: 7, kit: { module: 'demo', component: 'Bar', props } }) as unknown as CodeUINode;
const row = (name: string) => document.querySelector<HTMLElement>(`[data-kit-prop="${name}"]`)!;
const type = (name: string, text: string) => {
  const input = row(name).querySelector('input')!;
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: text } });
  fireEvent.blur(input);
};

beforeEach(() => {
  mocks.spliceKitProp.mockClear();
  mocks.kits = [
    {
      module: 'demo',
      components: [
        {
          name: 'Bar',
          props: [
            prop('label', 'string'),
            prop('value', 'number'),
            prop('width', 'size'),
            prop('onDone', 'callback'),
            prop('uiTransform', 'code'),
            prop('id', 'string', { required: true }),
          ],
        },
      ],
    },
  ];
});

describe('when a kit component is selected', () => {
  it('should show its props with their values, but not those of the other groups', () => {
    render(<KitPropsPanel node={node([{ name: 'value', value: 4 }])} />);

    expect(row('value').querySelector('input')!.value).toBe('4');
    expect(row('label').querySelector('input')!.value).toBe('');
    expect(row('uiTransform')).toBeNull();
  });

  it('should write each value in its own type', () => {
    render(<KitPropsPanel node={node([])} />);
    type('value', '12');
    type('width', '50%');
    type('label', '12');

    expect(mocks.spliceKitProp.mock.calls.map(c => [c[1].name, c[2]])).toEqual([
      ['value', 12],
      ['width', '50%'],
      ['label', '12'],
    ]);
  });

  it('should go back to the default when emptied, unless the prop is required', () => {
    const props = [
      { name: 'label', value: 'Hi' },
      { name: 'id', value: 'a' },
    ];
    render(<KitPropsPanel node={node(props)} />);
    type('label', '');
    type('id', '');

    expect(mocks.spliceKitProp).toHaveBeenCalledTimes(1);
    expect(mocks.spliceKitProp).toHaveBeenCalledWith(
      7,
      expect.objectContaining({ name: 'label' }),
      undefined,
    );
    expect(screen.queryByLabelText('Reset Id to its default')).toBeNull();
  });

  it('should name the handler of a callback', () => {
    const expr = '() => save({ state, props })';
    render(<KitPropsPanel node={node([{ name: 'onDone', expr }])} />);

    expect(row('onDone').textContent).toContain('save');
    expect(row('onDone').textContent).not.toContain('=>');
  });

  it('should also show a prop the kit does not describe', () => {
    render(<KitPropsPanel node={node([{ name: 'secret', value: true }])} />);

    expect(row('secret').querySelector('input[type="checkbox"]')).not.toBeNull();
  });
});
