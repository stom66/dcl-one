import React, { useCallback, useEffect, useMemo, useState } from 'react';

import { useFontSupport } from '../../../hooks/useFontSupport';
import {
  addGoogleFont,
  defaultStyle,
  FONT_CATEGORIES,
  type FontCategory,
  type FontStyle,
  type GoogleFont,
  loadPreviews,
  previewFamily,
  sceneFontPath,
  searchFonts,
  styleLabel,
} from '../../../lib/google-fonts';
import { getSceneClient } from '../../../lib/rpc/scene';
import { FONT_SRC_MIN_SDK, useSceneFonts } from '../../../lib/scene-fonts';
import { cx } from '../../../lib/utils/cx';
import { Button } from '../../Button';
import { Modal, ModalTitleBar } from '../../Modal';
import { Alert, Dropdown, SearchField } from '../../ui';

import styles from './GoogleFontsModal.module.css';

const PAGE = 30;
const LOAD_AHEAD_PX = 300;
const SEARCH_DELAY_MS = 200;
const SAMPLE = 'The quick brown fox jumps 0123456789';

const CATEGORY_OPTIONS = [{ value: '', label: 'All categories' }, ...FONT_CATEGORIES];

const isSameStyle = (a: FontStyle, b: FontStyle) => a.weight === b.weight && a.italic === b.italic;

const previewCss = (family: string, { weight, italic }: FontStyle): React.CSSProperties => ({
  fontFamily: `"${previewFamily(family)}", var(--font-family)`,
  fontWeight: weight,
  fontStyle: italic ? 'italic' : 'normal',
});

interface GoogleFontsModalProps {
  onClose: () => void;
  /** Set when the font is picked for a node: gets the path of the file once it is in the scene. */
  onUse?: (path: string) => void;
}

/** Browses Google Fonts and saves the picked style as a `.ttf` file of the scene. */
export const GoogleFontsModal: React.FC<GoogleFontsModalProps> = ({ onClose, onUse }) => {
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<FontCategory | null>(null);
  const [shown, setShown] = useState(PAGE);
  const [font, setFont] = useState<GoogleFont | null>(null);
  const [style, setStyle] = useState<FontStyle | null>(null);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sceneFonts = useSceneFonts();
  const { tooOld, update, updateSdk } = useFontSupport();
  const canAdd = !!getSceneClient();

  useEffect(() => {
    const timer = setTimeout(() => {
      setQuery(search);
      setShown(PAGE);
    }, SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [search]);

  const results = useMemo(() => searchFonts(query, category), [query, category]);

  useEffect(() => {
    const page = results.slice(Math.max(0, shown - PAGE), shown);
    void loadPreviews(
      page.map(item => ({ font: item, styles: [defaultStyle(item)] })),
      page.map(item => item.family).join(''),
    );
  }, [results, shown]);

  useEffect(() => {
    if (font) void loadPreviews([{ font, styles: font.styles }], SAMPLE);
  }, [font]);

  const handleScroll = useCallback(
    (e: React.UIEvent<HTMLElement>) => {
      const { scrollTop, clientHeight, scrollHeight } = e.currentTarget;
      if (shown < results.length && scrollTop + clientHeight > scrollHeight - LOAD_AHEAD_PX)
        setShown(shown + PAGE);
    },
    [shown, results],
  );

  const pick = (next: GoogleFont) => {
    setFont(next);
    setStyle(defaultStyle(next));
    setError(null);
  };

  const inScene = (item: GoogleFont, itemStyle: FontStyle) =>
    sceneFonts.includes(sceneFontPath(item, itemStyle));
  const selectedInScene = !!font && !!style && inScene(font, style);

  const handleAdd = async () => {
    if (!font || !style) return;
    setAdding(true);
    setError(null);
    try {
      const path = selectedInScene ? sceneFontPath(font, style) : await addGoogleFont(font, style);
      onUse?.(path);
    } catch (cause) {
      console.error('Failed to add the font:', cause);
      setError(`Couldn’t add ${font.family}. Check your connection and try again.`);
    } finally {
      setAdding(false);
    }
  };

  const addLabel = () => {
    if (adding) return 'Adding…';
    if (onUse) return selectedInScene ? 'Use font' : 'Add and use';
    return selectedInScene ? 'Added' : 'Add to scene';
  };

  return (
    <Modal
      isOpen
      onRequestClose={adding ? undefined : onClose}
      className={cx('Modal--glow', styles.modal)}
      overlayClassName={styles.overlay}
    >
      <ModalTitleBar
        title="Google Fonts"
        onClose={onClose}
        closeDisabled={adding}
      />
      <div className={styles.filters}>
        <SearchField
          value={search}
          onChange={setSearch}
          placeholder="Search fonts"
          autoFocus
          className={styles.search}
        />
        <div className={styles.category}>
          <Dropdown
            options={CATEGORY_OPTIONS}
            value={category ?? ''}
            aria-label="Category"
            onChange={e => {
              setCategory((e.target.value || null) as FontCategory | null);
              setShown(PAGE);
            }}
          />
        </div>
      </div>
      <div className={styles.columns}>
        {results.length > 0 ? (
          <ul
            // A new result list starts from its top.
            key={`${query}|${category}`}
            className={styles.list}
            aria-label="Fonts"
            onScroll={handleScroll}
          >
            {results.slice(0, shown).map(item => (
              <li key={item.family}>
                <button
                  type="button"
                  className={styles.family}
                  aria-label={item.family}
                  aria-pressed={item === font}
                  onClick={() => pick(item)}
                >
                  <span
                    className={styles.familySample}
                    style={previewCss(item.family, defaultStyle(item))}
                  >
                    {item.family}
                  </span>
                  <span className={styles.familyName}>
                    {item.family} · {item.styles.length}{' '}
                    {item.styles.length === 1 ? 'style' : 'styles'}
                    {item.styles.some(itemStyle => inScene(item, itemStyle)) ? ' · In scene' : ''}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className={styles.empty}>No fonts match your search.</p>
        )}
        {font && style ? (
          <div
            className={styles.styles}
            role="radiogroup"
            aria-label={`${font.family} styles`}
          >
            {font.styles.map(item => (
              <label
                key={styleLabel(item)}
                className={styles.style}
              >
                <input
                  type="radio"
                  name="google-font-style"
                  aria-label={styleLabel(item)}
                  checked={isSameStyle(item, style)}
                  onChange={() => setStyle(item)}
                />
                <span className={styles.styleText}>
                  <span className={styles.styleName}>
                    {styleLabel(item)}
                    {inScene(font, item) ? ' · In scene' : ''}
                  </span>
                  <span
                    className={styles.sample}
                    style={previewCss(font.family, item)}
                  >
                    {SAMPLE}
                  </span>
                </span>
              </label>
            ))}
          </div>
        ) : (
          <p className={styles.empty}>Pick a font to see its styles.</p>
        )}
      </div>
      <div className={styles.footer}>
        {error && <Alert severity="error">{error}</Alert>}
        {!canAdd && <Alert severity="info">Fonts can only be added from Creator Hub.</Alert>}
        {tooOld && (
          <Alert severity="warning">
            {update === 'failed'
              ? 'Couldn’t update the SDK. Update @dcl/sdk in your scene and try again.'
              : `This scene needs @dcl/sdk ${FONT_SRC_MIN_SDK} or newer to use custom fonts.`}{' '}
            <Button
              variant="text"
              size="sm"
              disabled={update === 'updating'}
              onClick={() => void updateSdk()}
            >
              {update === 'updating' ? 'Updating…' : 'Update SDK'}
            </Button>
          </Alert>
        )}
        <div className={styles.actions}>
          <p className={styles.note}>
            Saved to assets/fonts with its license. The desktop client shows it once the scene’s
            assets are optimized.
          </p>
          <Button
            variant="primary"
            size="md"
            className={styles.add}
            disabled={!canAdd || !font || adding || (onUse ? tooOld : selectedInScene)}
            onClick={() => void handleAdd()}
          >
            {addLabel()}
          </Button>
        </div>
      </div>
    </Modal>
  );
};
