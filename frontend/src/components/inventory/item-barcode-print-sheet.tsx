"use client";

import JsBarcode from "jsbarcode";
import { useEffect, useRef } from "react";
import type { CSSProperties } from "react";

export type ItemBarcodeLabel = {
  id: string;
  name: string;
  sku: string;
  barcode: string;
  quantity: number;
  sellingPrice: number | string;
  shopName: string;
};

type ItemBarcodePrintSheetProps = {
  labels: ItemBarcodeLabel[];
  labelWidthMm: number;
  labelHeightMm: number;
  columns: number;
  rows: number;
};

function BarcodeGraphic({ value }: { value: string }) {
  const svgRef = useRef<SVGSVGElement>(null);

  useEffect(() => {
    if (!svgRef.current) return;
    JsBarcode(svgRef.current, value, {
      format: "CODE128",
      width: 1.4,
      height: 36,
      displayValue: false,
      margin: 0,
    });
  }, [value]);

  return <svg ref={svgRef} className="item-barcode-graphic" aria-label={`Barcode ${value}`} />;
}

export function ItemBarcodePrintSheet({
  labels,
  labelWidthMm,
  labelHeightMm,
  columns,
  rows,
}: ItemBarcodePrintSheetProps) {
  const labelsPerPage = columns * rows;
  const pageWidthMm = labelWidthMm * columns;
  const pageHeightMm = labelHeightMm * rows;
  const pages: ItemBarcodeLabel[][] = [];

  for (let offset = 0; offset < labels.length; offset += labelsPerPage) {
    pages.push(labels.slice(offset, offset + labelsPerPage));
  }

  return (
    <div
      className="item-barcode-print-root"
      style={{ "--page-width": `${pageWidthMm}mm`, "--page-height": `${pageHeightMm}mm` } as CSSProperties}
    >
      {pages.map((page, pageIndex) => (
        <section
          className="item-barcode-page"
          key={`page-${pageIndex}`}
          style={{
            gridTemplateColumns: `repeat(${columns}, ${labelWidthMm}mm)`,
            gridTemplateRows: `repeat(${rows}, ${labelHeightMm}mm)`,
          }}
        >
          {page.map((label, labelIndex) => (
            <article
              className="item-barcode-label"
              key={`${label.id}-${labelIndex}`}
              style={{ width: `${labelWidthMm}mm`, height: `${labelHeightMm}mm` }}
            >
              <div className="item-barcode-name">{label.name}</div>
              <BarcodeGraphic value={label.barcode} />
              <div className="item-barcode-code">{label.barcode}</div>
              <div className="item-barcode-price">
                Rs. {Number(label.sellingPrice).toFixed(2)}
              </div>
              <div className="item-barcode-shop">{label.shopName}</div>
            </article>
          ))}
        </section>
      ))}
      <style jsx global>{`
        .item-barcode-print-root {
          width: var(--page-width);
        }
        .item-barcode-page {
          box-sizing: border-box;
          display: grid;
          width: var(--page-width);
          height: var(--page-height);
          overflow: hidden;
          background: #fff;
        }
        .item-barcode-label {
          box-sizing: border-box;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 0.5mm;
          overflow: hidden;
          padding: 1.5mm;
          background: white;
          color: #000;
          text-align: center;
          font-family: Arial, sans-serif;
        }
        .item-barcode-name {
          width: 100%;
          overflow-wrap: anywhere;
          white-space: normal;
          font-size: 7pt;
          font-weight: 700;
          line-height: 1.05;
        }
        .item-barcode-graphic {
          display: block;
          max-width: 100%;
          max-height: 45%;
          flex-shrink: 1;
        }
        .item-barcode-code {
          width: 100%;
          overflow: hidden;
          font-family: monospace;
          font-size: 7pt;
          line-height: 1;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .item-barcode-price {
          font-size: 8pt;
          font-weight: 700;
          line-height: 1;
          white-space: nowrap;
        }
        .item-barcode-shop {
          max-width: 100%;
          overflow: hidden;
          font-size: 6pt;
          font-weight: 600;
          line-height: 1;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        @media print {
          @page {
            size: ${pageWidthMm}mm ${pageHeightMm}mm;
            margin: 0;
          }
          html,
          body {
            width: var(--page-width);
            margin: 0;
          }
          body * {
            visibility: hidden;
          }
          .item-barcode-print-root,
          .item-barcode-print-root * {
            visibility: visible;
          }
          .item-barcode-print-root {
            position: absolute;
            left: 0;
            top: 0;
            margin: 0;
          }
          .item-barcode-page {
            break-after: page;
            page-break-after: always;
          }
          .item-barcode-page:last-child {
            break-after: auto;
            page-break-after: auto;
          }
        }
      `}</style>
    </div>
  );
}
