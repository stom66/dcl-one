import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import * as store from '../../code/store';
import { BOOTSWATCH_THEMES, DECENTRALAND_THEME, THEME_PRESETS } from '../../code/theme-presets';
import { ThemePanel } from './ThemePanel';

const DARKLY = BOOTSWATCH_THEMES.find(t => t.id === 'darkly')!;
let theme: Partial<store.ThemeColors> | null;
let themeError: string | null;

vi.mock('../../code/store', () => ({ setThemeColors: vi.fn(), useCodeState: vi.fn() }));
vi.mock('../../../../lib/logic/analytics', () => ({
  analytics: { track: vi.fn() },
  Event: { EDIT_UI_PROPERTY: 'Edit UI Property' },
}));

beforeEach(() => {
  theme = null;
  themeError = null;
  vi.mocked(store.setThemeColors).mockReset().mockResolvedValue(true);
  vi.mocked(store.useCodeState).mockImplementation(
    () => ({ theme, themeError }) as unknown as store.CodeState,
  );
});
afterEach(cleanup);

describe('ThemePanel', () => {
  it('should offer every theme and no colours while the scene has none', () => {
    render(<ThemePanel />);
    expect(screen.getAllByRole('radio')).toHaveLength(THEME_PRESETS.length);
    expect(screen.queryAllByRole('radio', { checked: true })).toHaveLength(0);
    expect(screen.queryByLabelText('Hex color')).toBeNull();
  });

  it('should apply a picked theme and offer to undo it', async () => {
    theme = DECENTRALAND_THEME.colors;
    render(<ThemePanel />);
    fireEvent.click(screen.getByRole('radio', { name: 'Darkly' }));
    expect(store.setThemeColors).toHaveBeenCalledWith(DARKLY.colors);
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    await waitFor(() =>
      expect(store.setThemeColors).toHaveBeenLastCalledWith(DECENTRALAND_THEME.colors),
    );
  });

  it('should name the theme Custom once a colour differs, and change one colour alone', async () => {
    theme = { ...DARKLY.colors, primary: '#123456' };
    const { container } = render(<ThemePanel />);
    expect(screen.getByRole('status').textContent).toBe('Theme: Custom');
    const hex = container.querySelector<HTMLInputElement>('[data-theme-color="body"] input')!;
    fireEvent.change(hex, { target: { value: 'ABCDEF' } });
    // the field reports changes on the next tick
    await waitFor(() => expect(store.setThemeColors).toHaveBeenCalledWith({ body: '#abcdef' }));
  });

  it('should say why the theme file could not be changed', () => {
    themeError = 'nope';
    render(<ThemePanel />);
    expect(screen.getByRole('alert').textContent).toBe('nope');
  });
});
