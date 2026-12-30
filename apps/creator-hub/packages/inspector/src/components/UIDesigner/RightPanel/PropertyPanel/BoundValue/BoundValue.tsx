import React from 'react';

import { useCodeState } from '../../../code/store';
import { themeKeyOf } from '../../../code/theme-file';
import { THEME_COLOR_LABELS } from '../../ThemePanel/labels';

import './BoundValue.css';

/** What a field is bound to: a variable's expression, or a theme colour by its name with its swatch. */
export const BoundValue: React.FC<{ expr: string }> = ({ expr }) => {
  const { theme } = useCodeState();
  const key = themeKeyOf(expr);
  if (!key) return <span title={expr}>{expr}</span>;
  return (
    <span
      className="ui-designer-bound-theme"
      title={expr}
    >
      <span
        className="ui-designer-bound-theme-swatch"
        style={{ backgroundColor: theme?.[key] }}
        aria-hidden
      />
      Theme: {THEME_COLOR_LABELS[key]}
    </span>
  );
};
