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

export const formatStickerSerial = (prefix: string, serial: number | bigint, padLength: number) =>
  `${prefix.replace(/-+$/, '')}-${serial.toString().padStart(padLength, '0')}`;

export const createStickerSheets = (
  startSerial: number | bigint,
  stickerCount: number,
  prefix = 'REP',
  padLength = 10,
  codesPerSticker = 4,
): string[][] => {
  const sheets: string[][] = [];
  let serial = typeof startSerial === 'bigint' ? startSerial : BigInt(startSerial);
  const total = stickerCount * codesPerSticker;

  for (let offset = 0; offset < total; offset += codesPerSticker) {
    const sheet: string[] = [];
    for (let slot = 0; slot < codesPerSticker && offset + slot < total; slot += 1) {
      sheet.push(formatStickerSerial(prefix, serial, padLength));
      serial += 1n;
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
    widthMm?: number;
    heightMm?: number;
    columns?: number;
    rows?: number;
  } = {},
): string => {
  const brandName = options.brandName ?? 'SAGARA MOBILE';
  const config = options.config ?? DEFAULT_STICKER_SLOT_CONFIG;
  const widthMm = options.widthMm ?? 40;
  const heightMm = options.heightMm ?? 30;
  const dotWidth = Math.round(widthMm * config.dotsPerMm);
  const dotHeight = Math.round(heightMm * config.dotsPerMm);
  const cols = options.columns ?? Math.ceil(Math.sqrt(sheet.length * (widthMm / heightMm)));
  const rows = options.rows ?? Math.ceil(sheet.length / cols);
  const cellWidth = Math.floor(dotWidth / cols);
  const cellHeight = Math.floor(dotHeight / rows);
  const qrSize = Math.max(24, Math.min(
    Math.floor(cellWidth * 0.62),
    Math.floor(cellHeight * 0.56),
  ));
  const headerHeight = Math.max(12, Math.floor(cellHeight * 0.15));
  const serialHeight = Math.floor(cellHeight * 0.15);
  const lines = [
    `SIZE ${widthMm} mm,${heightMm} mm`,
    'GAP 2 mm,0 mm',
    'DIRECTION 1',
    `REFERENCE ${config.leftMarginDots},0`,
    'CLS',
  ];

  for (let index = 0; index < sheet.length; index += 1) {
    const code = sheet[index];
    if (!code) continue;
    const column = index % cols;
    const row = Math.floor(index / cols);
    const x = config.leftMarginDots + column * cellWidth;
    const y = row * cellHeight;
    const qrX = x + Math.max(2, Math.floor((cellWidth - qrSize) / 2));
    const qrY = y + headerHeight;

    lines.push(`TEXT ${x + 8},${y + 8},"0",0,1,1,"${brandName}"`);
    lines.push(`QRCODE ${qrX},${qrY},L,${qrSize},M,2,"${code}"`);
    lines.push(`TEXT ${x + 4},${y + cellHeight - serialHeight},"0",0,1,1,"${code}"`);
  }

  lines.push('PRINT 1,1');
  return `${lines.join('\r\n')}\r\n`;
};
