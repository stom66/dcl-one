import React, { useState } from 'react';
import { useDrag } from 'react-dnd';
import { IoCubeOutline, IoGridOutline } from 'react-icons/io5';

import { cx } from '../../../lib/utils/cx';
import {
  createRootFromLayout,
  type UiKit,
  type UiKitComponent,
  type UiKitLayout,
  useCodeState,
} from '../code/store';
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

/** The palette's part for UI kits: each kit's components by category, then its layouts. */
export const KitPalette: React.FC<{ enabled: boolean; disabledTitle: string }> = ({
  enabled,
  disabledTitle,
}) => {
  const { kits } = useCodeState();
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
    </>
  );
};

export default KitPalette;
