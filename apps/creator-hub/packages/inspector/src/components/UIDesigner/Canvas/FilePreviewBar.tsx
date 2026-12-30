import React, { useEffect, useRef } from 'react';

import { getSceneClient } from '../../../lib/rpc/scene';
import { useAppSelector } from '../../../redux/hooks';
import { getPlatform } from '../../../redux/ui-designer';
import { Dropdown } from '../../ui';
import { type FilePreview, openFilePreview, selectRootFile, useCodeState } from '../code/store';

import './FilePreviewBar.css';

function message(preview: FilePreview): string | null {
  if (preview.error) return preview.error;
  if (preview.loading) return preview.tree.length ? null : 'Loading preview…';
  if (preview.exports.length === 0) return 'This file has no layout to show.';
  if (preview.tree.length === 0) {
    return 'Nothing to show yet: this layout waits for something to happen in the running scene.';
  }
  return null;
}

/** Above the canvas while it shows a file that is previewed, not edited. */
export const FilePreviewBar: React.FC<{ preview: FilePreview }> = ({ preview }) => {
  const platform = useAppSelector(getPlatform);
  const { filename, shown, exports } = preview;
  const { uiFiles } = useCodeState();
  const client = getSceneClient();
  const editable = uiFiles.some(f => f.filename === filename && f.editable);
  const open = (exportName?: string) => void openFilePreview(filename, platform, exportName);

  const drawnFor = useRef(platform);
  useEffect(() => {
    if (drawnFor.current === platform) return;
    drawnFor.current = platform;
    void openFilePreview(filename, platform, shown ?? undefined);
  }, [platform, filename, shown]);

  const text = message(preview);
  return (
    <div
      className="ui-designer-file-preview-bar"
      onMouseDown={e => e.stopPropagation()}
    >
      <div className="ui-designer-file-preview-row">
        <span
          className="ui-designer-file-preview-name"
          title={filename}
        >
          {filename.split('/').pop()}
        </span>
        <span className="ui-designer-file-preview-note">
          {editable ? 'Preview' : 'Preview only'}
        </span>
        {exports.length > 1 ? (
          <Dropdown
            aria-label="Layout to show"
            options={exports.map(name => ({ value: name, label: name }))}
            value={shown ?? exports[0]}
            onChange={e => open(e.target.value)}
          />
        ) : null}
        {editable ? (
          <button
            type="button"
            className="ui-designer-file-preview-refresh"
            title="Open the first component of this file that the 2D editor can edit"
            onClick={() => void selectRootFile(filename)}
          >
            Edit component
          </button>
        ) : null}
        {client ? (
          <button
            type="button"
            className="ui-designer-file-preview-refresh"
            onClick={() => void client.openFile(filename).catch(console.error)}
          >
            Open in code editor
          </button>
        ) : null}
        <button
          type="button"
          className="ui-designer-file-preview-refresh"
          disabled={preview.loading}
          onClick={() => open(shown ?? undefined)}
        >
          {preview.loading ? 'Loading…' : 'Refresh'}
        </button>
      </div>
      {text ? (
        <p
          className="ui-designer-file-preview-message"
          role={preview.error ? 'alert' : 'status'}
        >
          {text}
        </p>
      ) : null}
    </div>
  );
};

export default FilePreviewBar;
