export type StickerSlotConfig = {
  dpi: number;
  dotsPerMm: number;
  leftMarginDots: number;
  cellWidthDots: number;
  cellHeightDots: number;
  headerYDots: number;
  qrYDots: number;
  serialYDots: number;
  qrSizeDots: number;
};

export const DEFAULT_STICKER_SLOT_CONFIG: StickerSlotConfig = {
  dpi: 203,
  dotsPerMm: 8,
  leftMarginDots: 8,
  cellWidthDots: 156,
  cellHeightDots: 120,
  headerYDots: 12,
  qrYDots: 34,
  serialYDots: 112,
  qrSizeDots: 72,
};

export const chunkStickerCodes = (
  startSerial: number,
  stickerCount: number,
  prefix = "REP",
  padLength = 10,
  codesPerSticker = 4,
): string[][] => {
  const sheets: string[][] = [];
  const total = stickerCount * codesPerSticker;
  for (let offset = 0; offset < total; offset += codesPerSticker) {
    const sheet: string[] = [];
    for (let slot = 0; slot < codesPerSticker && offset + slot < total; slot += 1) {
      sheet.push(`${prefix}-${String(startSerial + offset + slot).padStart(padLength, "0")}`);
    }
    sheets.push(sheet);
  }
  return sheets;
};

export const buildQuadTspl = (
  sheet: string[],
  options: {
    brandName?: string;
    config?: StickerSlotConfig;
  } = {},
): string => {
  const brandName = options.brandName ?? "SAGARA MOBILE";
  const config = options.config ?? DEFAULT_STICKER_SLOT_CONFIG;
  const lines = [
    "SIZE 41 mm,32 mm",
    "GAP 2 mm,0 mm",
    "DIRECTION 1",
    `REFERENCE ${config.leftMarginDots},0`,
    "CLS",
  ];

  for (let index = 0; index < 4; index += 1) {
    const code = sheet[index];
    if (!code) continue;
    const column = index % 2;
    const row = Math.floor(index / 2);
    const x = config.leftMarginDots + column * config.cellWidthDots;
    const y = row * config.cellHeightDots;

    lines.push(`TEXT ${x + 20},${y + config.headerYDots},"0",0,1,1,"${brandName}"`);
    lines.push(`QRCODE ${x + 42},${y + config.qrYDots},L,8,A,0,M2,S7,"${code}"`);
    lines.push(`TEXT ${x + 18},${y + config.serialYDots},"0",0,1,1,"${code}"`);
  }

  lines.push("PRINT 1,1");
  return `${lines.join("\r\n")}\r\n`;
};
