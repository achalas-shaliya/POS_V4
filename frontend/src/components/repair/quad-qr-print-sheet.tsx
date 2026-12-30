"use client";

import { QRCodeSVG } from "qrcode.react";

type QuadQrPrintSheetProps = {
  sheets: string[][];
  brandName?: string;
  widthMm?: number;
  heightMm?: number;
  columns?: number;
  rows?: number;
};

export function QuadQrPrintSheet({
  sheets,
  brandName = "SAGARA MOBILE",
  widthMm = 40,
  heightMm = 30,
  columns,
  rows,
}: QuadQrPrintSheetProps) {
  const firstSheet = sheets[0] ?? [];
  const count = firstSheet.length;
  const cols = columns && columns > 0
    ? columns
    : (count > 0 ? Math.max(1, Math.ceil(Math.sqrt(count * (widthMm / heightMm)))) : 1);
  const rowCount = rows && rows > 0
    ? rows
    : (count > 0 ? Math.ceil(count / cols) : 1);
  const cellWidth = widthMm / cols;
  const cellHeight = heightMm / rowCount;
  const qrSize = Math.max(6, Math.min(cellWidth * 0.62, cellHeight * 0.56));

  return (
    <div className="quad-qr-print-root">
      {sheets.map((sheet, sheetIndex) => (
        <section
          className="quad-qr-sheet"
          key={`${sheetIndex}-${sheet.join("-")}`}
          style={{
            width: `${widthMm}mm`,
            height: `${heightMm}mm`,
            gridTemplateColumns: `repeat(${cols}, ${cellWidth}mm)`,
            gridTemplateRows: `repeat(${rowCount}, ${cellHeight}mm)`,
          }}
        >
          {sheet.map((code, slotIndex) => (
            <div
              className="quad-qr-slot"
              key={`${code}-${slotIndex}`}
              style={{ width: `${cellWidth}mm`, height: `${cellHeight}mm` }}
            >
              <div className="quad-qr-brand">{brandName}</div>
              <QRCodeSVG
                value={code}
                size={190}
                level="M"
                marginSize={4}
                className="quad-qr-code"
                style={{ width: `${qrSize}mm`, height: `${qrSize}mm` }}
              />
              <div className="quad-qr-serial">{code}</div>
            </div>
          ))}
        </section>
      ))}
      <style jsx global>{`
        .quad-qr-print-root {
          width: 41mm;
        }
        .quad-qr-sheet {
          box-sizing: border-box;
          width: 41mm;
          height: 32mm;
          display: grid;
          grid-template-columns: repeat(2, 20.5mm);
          grid-template-rows: repeat(2, 16mm);
          background: #fff;
        }
        .quad-qr-slot {
          box-sizing: border-box;
          width: 20.5mm;
          height: 16mm;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          overflow: hidden;
        }
        .quad-qr-brand,
        .quad-qr-serial {
          width: 18.5mm;
          overflow: hidden;
          white-space: nowrap;
          text-align: center;
          color: #000;
          font-family: Arial, sans-serif;
          line-height: 1;
        }
        .quad-qr-brand {
          height: 2mm;
          font-size: 2mm;
          font-weight: 700;
        }
        .quad-qr-serial {
          height: 2.4mm;
          font-family: monospace;
          font-size: 1.65mm;
          font-weight: 700;
        }
        .quad-qr-code {
          flex-shrink: 0;
        }
        @media print {
          @page {
            size: ${widthMm}mm ${heightMm}mm;
            margin: 0;
          }
          body {
            margin: 0;
          }
          body * {
            visibility: hidden;
          }
          .quad-qr-print-root {
            width: 41mm;
            margin: 0;
            position: absolute;
            left: 0;
            top: 0;
            visibility: visible;
          }
          .quad-qr-print-root * {
            visibility: visible;
          }
          .quad-qr-sheet {
            width: 41mm;
            height: 32mm;
            display: grid;
            grid-template-columns: repeat(2, 20.5mm);
            grid-template-rows: repeat(2, 16mm);
            break-after: page;
            page-break-after: always;
            overflow: hidden;
          }
          .quad-qr-sheet:last-child {
            break-after: auto;
            page-break-after: auto;
          }
          .quad-qr-slot {
            box-sizing: border-box;
            width: 20.5mm;
            height: 16mm;
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            background: #fff;
          }
          .quad-qr-brand,
          .quad-qr-serial {
            width: 18.5mm;
            overflow: hidden;
            white-space: nowrap;
            text-align: center;
            color: #000;
            font-family: Arial, sans-serif;
            line-height: 1;
          }
          .quad-qr-brand {
            height: 2mm;
            font-size: 2mm;
            font-weight: 700;
            letter-spacing: 0.05mm;
          }
          .quad-qr-serial {
            height: 2.4mm;
            font-family: monospace;
            font-size: 1.65mm;
            font-weight: 700;
          }
          .quad-qr-code {
            flex-shrink: 0;
          }
        }
      `}</style>
    </div>
  );
}
