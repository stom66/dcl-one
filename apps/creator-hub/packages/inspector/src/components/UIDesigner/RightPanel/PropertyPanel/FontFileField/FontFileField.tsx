import React, { useMemo, useState } from 'react';

import { useFontSupport } from '../../../../../hooks/useFontSupport';
import { FONT_SRC_MIN_SDK, useSceneFonts } from '../../../../../lib/scene-fonts';
import { Button } from '../../../../Button';
import { Dropdown } from '../../../../ui';
import { GoogleFontsModal } from '../../../GoogleFontsModal';

import styles from './FontFileField.module.css';

interface FontFileFieldProps {
  /** The `fontSrc` of the node, empty while it has none. */
  value: string;
  label?: string;
  onChange: (path: string) => void;
}

const fileName = (path: string) => path.slice(path.lastIndexOf('/') + 1).replace(/\.ttf$/i, '');

/** Picks the node's font among the scene's font files, or from Google Fonts. */
export const FontFileField: React.FC<FontFileFieldProps> = ({ value, label, onChange }) => {
  const fonts = useSceneFonts();
  const { tooOld, update, updateSdk } = useFontSupport();
  const [browsing, setBrowsing] = useState(false);

  const options = useMemo(() => {
    const missing =
      value && !fonts.includes(value) ? [{ value, label: `${value} (not found)` }] : [];
    return [
      { value: '', label: 'None' },
      ...missing,
      ...fonts.map(path => ({ value: path, label: fileName(path) })),
    ];
  }, [fonts, value]);

  if (tooOld) {
    return (
      <div className={styles.root}>
        <p className={styles.hint}>
          {update === 'failed'
            ? 'Couldn’t update the SDK. Update @dcl/sdk in your scene and try again.'
            : `Custom fonts need @dcl/sdk ${FONT_SRC_MIN_SDK} or newer.`}
        </p>
        <Button
          variant="secondary"
          size="sm"
          disabled={update === 'updating'}
          onClick={() => void updateSdk()}
        >
          {update === 'updating' ? 'Updating…' : 'Update SDK'}
        </Button>
      </div>
    );
  }

  return (
    <div className={styles.root}>
      <Dropdown
        options={options}
        value={value}
        aria-label={label}
        searchable={fonts.length > 8}
        onChange={e => onChange(e.target.value)}
      />
      <Button
        variant="secondary"
        size="sm"
        onClick={() => setBrowsing(true)}
      >
        Browse Google Fonts
      </Button>
      {browsing && (
        <GoogleFontsModal
          onClose={() => setBrowsing(false)}
          onUse={path => {
            onChange(path);
            setBrowsing(false);
          }}
        />
      )}
    </div>
  );
};
