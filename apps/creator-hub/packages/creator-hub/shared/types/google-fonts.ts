/** One style of a Google Fonts family, and where its license text is in the google/fonts repository. */
export type GoogleFontRequest = {
  family: string;
  weight: number;
  italic: boolean;
  /** Such as `ofl/lobster/OFL.txt`. */
  license: string;
};

export type GoogleFontFiles = { font: Uint8Array; license: Uint8Array };
