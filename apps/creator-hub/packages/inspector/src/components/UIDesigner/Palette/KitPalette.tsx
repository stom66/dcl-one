import React, { useState } from 'react';
import { useDrag } from 'react-dnd';
import { IoCubeOutline, IoDownloadOutline, IoGridOutline } from 'react-icons/io5';

import { getSceneClient } from '../../../lib/rpc/scene';
import { cx } from '../../../lib/utils/cx';
import {
  createRootFromLayout,
  refreshUiKits,
  type UiKit,
  type UiKitComponent,
  type UiKitLayout,
  useCodeState,
} from '../code/store';
import { DUCK_KIT } from '../code/ui-kits';
import { UI_DESIGNER_DND_TYPE, type UIDesignerDragItem } from '../shared/dnd';

const KitCard: React.FC<{
  kit: UiKit;
  component: UiKitComponent;
  enabled: boolean;
  disabledTitle: string;
}> = ({ kit, component, enabled, disabledTitle }) => {
  const [{ isDragging }, drag] = useDrag<UIDesignerDragItem, unknown, { isDragging: boolean }>(
    () => ({
      type: UI_DESIGNER_DND_TYPE,
      item: { source: 'kit', module: kit.module, component: component.name },
      canDrag: enabled,
      collect: monitor => ({ isDragging: monitor.isDragging() }),
    }),
    [kit.module, component.name, enabled],
  );
  return (
    <div
      ref={drag as unknown as React.Ref<HTMLDivElement>}
      className={cx('ui-designer-palette-card', { disabled: !enabled })}
      style={{ opacity: isDragging ? 0.4 : 1 }}
      aria-label={`Add ${component.label}`}
      aria-disabled={!enabled}
      title={
        enabled
          ? [`Drag onto the canvas to add ${component.label}`, component.description]
              .filter(Boolean)
              .join('. ')
          : disabledTitle
      }
    >
      <span className="ui-designer-palette-icon">
        <IoCubeOutline />
      </span>
      <span className="ui-designer-palette-label">{component.label}</span>
    </div>
  );
};

const LayoutCard: React.FC<{ kit: UiKit; layout: UiKitLayout }> = ({ kit, layout }) => {
  const [adding, setAdding] = useState(false);
  const add = async () => {
    setAdding(true);
    try {
      await createRootFromLayout(kit.module, layout.name);
    } finally {
      setAdding(false);
    }
  };
  return (
    <button
      type="button"
      className="ui-designer-palette-card ui-designer-palette-layout"
      disabled={adding}
      title={[`Add ${layout.label} to the scene as a new GUI`, layout.description]
        .filter(Boolean)
        .join('. ')}
      onClick={() => void add()}
    >
      <span className="ui-designer-palette-icon">
        <IoGridOutline />
      </span>
      <span className="ui-designer-palette-label">{adding ? 'Adding…' : layout.label}</span>
    </button>
  );
};

const Section: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <section
    className="ui-designer-palette-section"
    aria-label={title}
  >
    <h3 className="ui-designer-palette-title">{title}</h3>
    <div className="ui-designer-palette-cards">{children}</div>
  </section>
);

const InstallCard: React.FC = () => {
  const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle');
  const client = getSceneClient();
  if (!client) return null;
  const install = async () => {
    setState('busy');
    try {
      const { ok } = await client.installUiKit();
      if (ok) await refreshUiKits();
      setState(ok ? 'idle' : 'failed');
    } catch {
      setState('failed');
    }
  };
  return (
    <Section title="DUCK">
      <button
        type="button"
        className="ui-designer-palette-card ui-designer-palette-layout"
        disabled={state === 'busy'}
        title={
          state === 'failed'
            ? `Couldn’t install ${DUCK_KIT}. Click to try again.`
            : `Install ${DUCK_KIT} in this scene: ready-made buttons, bars, windows and layouts`
        }
        onClick={() => void install()}
      >
        <span className="ui-designer-palette-icon">
          <IoDownloadOutline />
        </span>
        <span className="ui-designer-palette-label">
          {state === 'busy' ? 'Installing…' : state === 'failed' ? 'Try again' : 'Add DUCK'}
        </span>
      </button>
    </Section>
  );
};

/** The palette's part for UI kits: each kit's components by category, then its layouts. */
export const KitPalette: React.FC<{ enabled: boolean; disabledTitle: string }> = ({
  enabled,
  disabledTitle,
}) => {
  const { kits, kitsKnown } = useCodeState();
  return (
    <>
      {kits.map(kit => (
        <React.Fragment key={kit.module}>
          {kit.layouts.length > 0 ? (
            <Section title={`${kit.label} layouts`}>
              {kit.layouts.map(layout => (
                <LayoutCard
                  key={layout.name}
                  kit={kit}
                  layout={layout}
                />
              ))}
            </Section>
          ) : null}
          {[...new Set(kit.components.map(c => c.category))].map(category => (
            <Section
              key={category}
              title={`${kit.label} ${category.toLowerCase()}`}
            >
              {kit.components
                .filter(c => c.category === category)
                .map(component => (
                  <KitCard
                    key={component.name}
                    kit={kit}
                    component={component}
                    enabled={enabled}
                    disabledTitle={disabledTitle}
                  />
                ))}
            </Section>
          ))}
        </React.Fragment>
      ))}
      {!kitsKnown || kits.some(k => k.module === DUCK_KIT) ? null : <InstallCard />}
    </>
  );
};

export default KitPalette;
