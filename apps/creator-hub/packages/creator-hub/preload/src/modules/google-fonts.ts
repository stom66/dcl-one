import type { GoogleFontRequest } from '/shared/types/google-fonts';

import { invoke } from '../services/ipc';

export async function download(request: GoogleFontRequest) {
  return invoke('googleFonts.download', request);
}
