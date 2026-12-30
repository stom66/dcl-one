import { analytics, Event } from '../../../lib/logic/analytics';
import { spliceAddChild, spliceInsertComponent, spliceInsertKit } from '../code/store';
import type { DropPoint } from '../code/store-splices';
import type { UIDesignerDragItem } from '../shared/dnd';
import type { UINodeType } from '../shared/tree-model';

export function applyCanvasDrop(item: UIDesignerDragItem, entity: number, pos?: DropPoint): void {
  if (item.source === 'palette') {
    void spliceAddChild(entity, item.type as UINodeType, item.preset, pos);
  } else if (item.source === 'component') {
    void spliceInsertComponent(entity, item.name, pos);
    analytics.track(Event.NEST_UI_COMPONENT, {});
  } else if (item.source === 'kit') {
    void spliceInsertKit(entity, item.module, item.component, 'inside', pos);
  }
}
