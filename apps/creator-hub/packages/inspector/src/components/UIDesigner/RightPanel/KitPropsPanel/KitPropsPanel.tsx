import React, { useEffect, useMemo, useState } from 'react';
import type { Entity } from '@dcl/ecs';

import { Block } from '../../../Block';
import { Container } from '../../../Container';
import { CheckboxField, Dropdown, RgbaColorField, TextField } from '../../../ui';
import { spliceKitProp, type UiKitProp, useCodeState } from '../../code/store';
import type { CodeUINode, ComponentRefProp } from '../../code/types';
import { TrashIcon } from '../../icons';
import { findKitComponent } from '../../code/ui-kits';
import { BindableSubField } from '../PropertyPanel/BindableSubField';
import { CallbackField } from '../PropertyPanel/CallbackField';
import type { FieldConfig, FieldKind } from '../PropertyPanel/field-configs';

const FIELD_KIND: Record<UiKitProp['type'], FieldKind> = {
  string: 'string',
  number: 'number',
  boolean: 'boolean',
  enum: 'enum',
  color: 'color',
  size: 'string',
  callback: 'callback',
  code: 'string',
};

/** Props of the element that the panel's other groups edit. */
const SHOWN_ELSEWHERE = new Set(['key', 'uiTransform', 'uiBackground', 'uiText']);

type ColorValue = { r: number; g: number; b: number; a?: number };

const label = (name: string): string =>
  (name[0].toUpperCase() + name.slice(1)).replace(/([a-z\d])([A-Z])/g, '$1 $2');

/** The name of the handler in `() => save({ state, props })`, or the expression itself. */
const handlerName = (expr: string): string =>
  /^\([^)]*\)\s*=>\s*(\w+)\(\{[^}]*\}\)$/.exec(expr)?.[1] ?? expr;

const TextValue: React.FC<{
  prop: UiKitProp;
  value: string;
  onCommit: (text: string) => void;
}> = ({ prop, value, onCommit }) => {
  const [text, setText] = useState(value);
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    if (!focused) setText(value);
  }, [value, focused]);
  return (
    <TextField
      aria-label={label(prop.name)}
      type={prop.type === 'number' ? 'number' : 'text'}
      value={text}
      placeholder={prop.required ? 'Required' : 'Default'}
      onChange={e => setText(e.target.value)}
      onFocus={() => setFocused(true)}
      onBlur={e => {
        setFocused(false);
        // `onChange` comes late, so the input itself has the latest text.
        const typed = e.target.value;
        setText(typed);
        if (typed !== value) onCommit(typed);
      }}
    />
  );
};

const KitPropRow: React.FC<{ entity: number; prop: UiKitProp; current?: ComponentRefProp }> = ({
  entity,
  prop,
  current,
}) => {
  const set = (value: unknown) => void spliceKitProp(entity, prop, value);
  const field: FieldConfig = {
    label: label(prop.name),
    componentId: 'ui::props',
    path: prop.name,
    kind: FIELD_KIND[prop.type],
    ...(prop.type === 'string' ? { strictTypes: ['string'] } : {}),
  };
  const value = current?.value as unknown;

  if (prop.type === 'callback') {
    return (
      <div
        className="ui-designer-property-row"
        data-kit-prop={prop.name}
      >
        <CallbackField
          field={field}
          entity={entity as unknown as Entity}
          bound={current?.expr === undefined ? undefined : handlerName(current.expr)}
        />
      </div>
    );
  }

  const control = () => {
    switch (prop.type) {
      case 'boolean':
        return (
          <CheckboxField
            color="tertiary"
            aria-label={field.label}
            checked={value === true}
            onChange={e => set(e.target.checked)}
          />
        );
      case 'enum': {
        const options = prop.options ?? [];
        return (
          <Dropdown
            aria-label={field.label}
            options={[
              ...(prop.required ? [] : [{ value: '', label: 'Default' }]),
              ...options.map(o => ({ value: String(o), label: String(o) })),
            ]}
            value={value === undefined ? '' : String(value)}
            onChange={e => set(options.find(o => String(o) === String(e.target.value)))}
          />
        );
      }
      case 'color':
        return (
          <RgbaColorField
            value={
              value && typeof value === 'object'
                ? (value as ColorValue)
                : { r: 1, g: 1, b: 1, a: 1 }
            }
            onChange={set}
          />
        );
      case 'code':
        return (
          <em className="ui-designer-kit-prop-code">{current ? 'Set in the code' : 'Default'}</em>
        );
      default:
        return (
          <TextValue
            prop={prop}
            value={value === undefined ? '' : String(value)}
            onCommit={text => {
              if (text === '' && !prop.required) set(undefined);
              else if (text === '') return;
              else if (prop.type === 'string') set(text);
              else if (Number.isFinite(Number(text))) set(Number(text));
              else if (prop.type === 'size') set(text.trim());
            }}
          />
        );
    }
  };

  return (
    <div
      className="ui-designer-property-row"
      data-kit-prop={prop.name}
    >
      <Block
        label={field.label}
        info={prop.description}
      >
        {prop.type === 'code' ? (
          control()
        ) : (
          <BindableSubField
            field={field}
            entity={entity as unknown as Entity}
            bound={current?.expr}
          >
            {control()}
          </BindableSubField>
        )}
      </Block>
      {current && !prop.required ? (
        <button
          type="button"
          className="ui-designer-prop-remove ui-designer-icon-btn ui-designer-compact"
          aria-label={`Reset ${field.label} to its default`}
          title={`Reset ${field.label} to its default`}
          onClick={() => set(undefined)}
        >
          <TrashIcon />
        </button>
      ) : null}
    </div>
  );
};

/** The type a set prop shows as when the kit doesn't describe it. */
function guessType({ value, expr }: ComponentRefProp): UiKitProp['type'] {
  if (expr !== undefined) return 'code';
  const type = typeof value;
  return type === 'string' || type === 'number' || type === 'boolean' ? type : 'code';
}

/** The own props of a UI kit's component, as the kit's manifest describes them. */
export const KitPropsPanel: React.FC<{ node: CodeUINode }> = ({ node }) => {
  const { kits } = useCodeState();
  const kit = node.kit!;
  const described = findKitComponent(kits, kit.module, kit.component);
  const current = useMemo(() => new Map(kit.props.map(p => [p.name, p])), [kit.props]);

  const props = useMemo(() => {
    const known = described?.props ?? [];
    const names = new Set(known.map(p => p.name));
    const others = kit.props
      .filter(p => !names.has(p.name))
      .map((p): UiKitProp => ({ name: p.name, type: guessType(p), common: true }));
    return [...known, ...others].filter(p => !SHOWN_ELSEWHERE.has(p.name));
  }, [described, kit.props]);

  const isMain = (p: UiKitProp) => p.common || p.required || current.has(p.name);
  const main = props.filter(isMain);
  const more = props.filter(p => !isMain(p));
  const rows = (list: UiKitProp[]) => (
    <div className="ui-designer-property-rows">
      {list.map(prop => (
        <KitPropRow
          key={prop.name}
          entity={node.entity as unknown as number}
          prop={prop}
          current={current.get(prop.name)}
        />
      ))}
    </div>
  );

  if (props.length === 0) return null;
  return (
    <>
      {main.length > 0 ? <Container label={kit.component}>{rows(main)}</Container> : null}
      {more.length > 0 ? (
        <Container
          label={main.length > 0 ? 'More options' : kit.component}
          initialOpen={main.length === 0}
        >
          {rows(more)}
        </Container>
      ) : null}
    </>
  );
};

export default KitPropsPanel;
