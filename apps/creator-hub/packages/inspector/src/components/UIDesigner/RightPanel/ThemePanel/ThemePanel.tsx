import React, { useMemo, useState } from 'react';

import { analytics, Event } from '../../../../lib/logic/analytics';
import { cx } from '../../../../lib/utils/cx';
import { Block } from '../../../Block';
import { Container } from '../../../Container';
import { RgbaColorField } from '../../../ui';
import { hexToColor4 } from '../../../ui/RgbaColorField/color';
import { setThemeColors, useCodeState, type ThemeColors } from '../../code/store';
import { toThemeHex } from '../../code/theme-file';
import {
  matchPreset,
  THEME_COLOR_KEYS,
  THEME_PRESETS,
  type ThemeColorKey,
  type ThemePreset,
} from '../../code/theme-presets';
import { radioGroupKeyDown, radioTabIndex } from '../PropertyPanel/radio-group';
import { THEME_COLOR_LABELS } from './labels';

import './ThemePanel.css';

const PRESET_IDS = THEME_PRESETS.map(p => p.id);
const PREVIEW_KEYS: ThemeColorKey[] = [
  'primary',
  'secondary',
  'success',
  'info',
  'warning',
  'danger',
];

const ThemeCard: React.FC<{
  preset: ThemePreset;
  checked: boolean;
  tabIndex: number;
  onPick: () => void;
}> = ({ preset, checked, tabIndex, onPick }) => (
  <button
    type="button"
    role="radio"
    aria-checked={checked}
    aria-label={preset.name}
    tabIndex={tabIndex}
    className={cx('ui-designer-theme-card', { selected: checked })}
    style={{ backgroundColor: preset.colors.body, color: preset.colors.text }}
    onClick={onPick}
  >
    <span className="ui-designer-theme-card-name">{preset.name}</span>
    <span className="ui-designer-theme-card-colors">
      {PREVIEW_KEYS.map(key => (
        <span
          key={key}
          style={{ backgroundColor: preset.colors[key] }}
        />
      ))}
    </span>
  </button>
);

/** The scene's UI theme: pick one, then change any of its colours. Every colour linked to it follows. */
const ThemePanelComponent: React.FC = () => {
  const { theme, themeError } = useCodeState();
  const [previous, setPrevious] = useState<Partial<ThemeColors> | null>(null);
  const active = useMemo(() => (theme ? matchPreset(theme) : undefined), [theme]);
  const focused = active?.id ?? PRESET_IDS[0];

  const pick = async (id: string) => {
    const preset = THEME_PRESETS.find(p => p.id === id);
    if (!preset || id === active?.id) return;
    const before = theme;
    if (!(await setThemeColors(preset.colors))) return;
    setPrevious(before);
    analytics.track(Event.EDIT_UI_PROPERTY, { property: 'theme' });
  };

  const undo = async () => {
    if (previous && (await setThemeColors(previous))) setPrevious(null);
  };

  const setColor = (key: ThemeColorKey, hex: string) => {
    setPrevious(null);
    void setThemeColors({ [key]: hex });
    analytics.track(Event.EDIT_UI_PROPERTY, { property: `theme.${key}` });
  };

  return (
    <div className="ui-designer-theme-panel">
      <div className="ui-designer-theme-status">
        <span role="status">
          {theme ? `Theme: ${active?.name ?? 'Custom'}` : 'This scene has no theme yet.'}
        </span>
        {previous ? (
          <button
            type="button"
            className="ui-designer-theme-undo"
            onClick={() => void undo()}
          >
            Undo
          </button>
        ) : null}
      </div>
      <p className="ui-designer-logic-note">
        {theme
          ? 'New elements use these colours. To link a colour you already have, bind it to a theme colour in Properties.'
          : 'Pick one to start. New elements will use its colours, and change with it.'}
      </p>
      {themeError ? (
        <p
          className="ui-designer-theme-error"
          role="alert"
        >
          {themeError}
        </p>
      ) : null}
      <Container label="Themes">
        <div
          className="ui-designer-theme-grid"
          role="radiogroup"
          aria-label="UI theme"
          onKeyDown={radioGroupKeyDown(PRESET_IDS, focused, id => void pick(id))}
        >
          {THEME_PRESETS.map((preset, index) => (
            <ThemeCard
              key={preset.id}
              preset={preset}
              checked={preset.id === active?.id}
              tabIndex={radioTabIndex(PRESET_IDS, focused, index)}
              onPick={() => void pick(preset.id)}
            />
          ))}
        </div>
      </Container>
      {theme ? (
        <Container label="Colours">
          <div className="ui-designer-property-rows">
            {THEME_COLOR_KEYS.map(key => {
              const hex = theme[key];
              return hex ? (
                <div
                  className="ui-designer-property-row"
                  key={key}
                  data-theme-color={key}
                >
                  <Block label={THEME_COLOR_LABELS[key]}>
                    <RgbaColorField
                      value={hexToColor4(hex)}
                      onChange={next => setColor(key, toThemeHex(next))}
                    />
                  </Block>
                </div>
              ) : null;
            })}
          </div>
        </Container>
      ) : null}
    </div>
  );
};

export const ThemePanel = React.memo(ThemePanelComponent);

export default ThemePanel;
