import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type * as DataLayer from '../../../redux/data-layer';
import { GoogleFontsModal } from '.';

const mocks = vi.hoisted(() => ({
  host: {
    downloadGoogleFont: vi.fn(),
    getSdkVersion: vi.fn(),
    updateSdk: vi.fn(),
  },
  importAsset: vi.fn(),
  list: vi.fn(),
}));

vi.mock('../../../lib/rpc/scene', () => ({ getSceneClient: () => mocks.host }));
vi.mock('../../../redux/data-layer', async importOriginal => ({
  ...(await importOriginal<typeof DataLayer>()),
  getDataLayerInterface: () => ({ importAsset: mocks.importAsset }),
}));
vi.mock('../../../lib/data-layer/client/storage', () => ({
  getStorage: () => ({ list: mocks.list }),
}));

const FONT = new Uint8Array([0, 1, 0, 0]);
const LICENSE = new Uint8Array([79]);

describe('GoogleFontsModal', () => {
  let onUse: ReturnType<typeof vi.fn<(path: string) => void>>;

  beforeEach(() => {
    onUse = vi.fn();
    mocks.list.mockResolvedValue([]);
    mocks.importAsset.mockResolvedValue({});
    mocks.host.getSdkVersion.mockResolvedValue({ version: '7.31.0' });
    mocks.host.downloadGoogleFont.mockResolvedValue({ font: FONT, license: LICENSE });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('')),
    );
  });

  afterEach(() => {
    vi.resetAllMocks();
    vi.unstubAllGlobals();
  });

  const open = async (props: { onUse?: (path: string) => void } = {}) => {
    await act(async () => {
      render(
        <GoogleFontsModal
          onClose={vi.fn()}
          {...props}
        />,
      );
    });
  };

  describe('when a style is picked and added', () => {
    beforeEach(async () => {
      await open({ onUse });
      fireEvent.click(screen.getByRole('button', { name: 'Inter' }));
      fireEvent.click(screen.getByRole('radio', { name: 'Bold Italic' }));
      fireEvent.click(screen.getByRole('button', { name: 'Add and use' }));
      await waitFor(() => expect(onUse).toHaveBeenCalled());
    });

    it('should download that style', () => {
      expect(mocks.host.downloadGoogleFont).toHaveBeenCalledWith({
        family: 'Inter',
        weight: 700,
        italic: true,
        license: 'ofl/inter/OFL.txt',
      });
    });

    it('should save the font and its license in the scene', () => {
      const { basePath, assetPackageName, content } = mocks.importAsset.mock.calls[0][0];
      expect(`${basePath}/${assetPackageName}`).toBe('assets/fonts');
      expect([...content]).toEqual([
        ['Inter-BoldItalic.ttf', FONT],
        ['Inter-LICENSE.txt', LICENSE],
      ]);
    });

    it('should hand over the path the node takes', () => {
      expect(onUse).toHaveBeenCalledWith('assets/fonts/Inter-BoldItalic.ttf');
    });
  });

  describe('when the download fails', () => {
    beforeEach(async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      mocks.host.downloadGoogleFont.mockRejectedValue(new Error('offline'));
      await open({ onUse });
      fireEvent.click(screen.getByRole('button', { name: 'Lobster' }));
      fireEvent.click(screen.getByRole('button', { name: 'Add and use' }));
    });

    it('should say so and write nothing', async () => {
      await screen.findByText(/Couldn’t add Lobster/);
      expect(mocks.importAsset).not.toHaveBeenCalled();
      expect(onUse).not.toHaveBeenCalled();
    });

    it('should add the font when tried again', async () => {
      await screen.findByText(/Couldn’t add Lobster/);
      mocks.host.downloadGoogleFont.mockResolvedValue({ font: FONT, license: LICENSE });
      fireEvent.click(screen.getByRole('button', { name: 'Add and use' }));
      await waitFor(() => expect(onUse).toHaveBeenCalledWith('assets/fonts/Lobster-Regular.ttf'));
      expect(mocks.importAsset).toHaveBeenCalledTimes(1);
      expect(screen.queryByText(/Couldn’t add Lobster/)).toBeNull();
    });
  });

  describe('when the SDK of the scene is too old for custom fonts', () => {
    beforeEach(async () => {
      mocks.host.getSdkVersion.mockResolvedValue({ version: '7.30.0' });
      await open({ onUse });
      fireEvent.click(screen.getByRole('button', { name: 'Lobster' }));
    });

    it('should offer the update instead of using the font', async () => {
      await screen.findByRole('button', { name: 'Update SDK' });
      expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Add and use' }).disabled).toBe(
        true,
      );
    });
  });

  describe('when searching', () => {
    it('should list only the families that match', async () => {
      await open();
      fireEvent.change(screen.getByPlaceholderText('Search fonts'), {
        target: { value: 'press start' },
      });
      await waitFor(() => expect(screen.queryByRole('button', { name: 'Inter' })).toBeNull());
      screen.getByRole('button', { name: 'Press Start 2P' });
    });
  });
});
