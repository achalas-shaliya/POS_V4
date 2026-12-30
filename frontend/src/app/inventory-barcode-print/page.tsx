"use client";

import { useEffect, useState } from "react";
import {
  ItemBarcodePrintSheet,
  type ItemBarcodeLabel,
} from "@/components/inventory/item-barcode-print-sheet";

type PrintPayload = {
  labels: ItemBarcodeLabel[];
  labelWidthMm: number;
  labelHeightMm: number;
  columns: number;
  rows: number;
};

export default function InventoryBarcodePrintPage() {
  const [payload, setPayload] = useState<PrintPayload | null>(null);

  useEffect(() => {
    const raw = sessionStorage.getItem("pos.itemBarcodePrint");
    if (!raw) return;

    try {
      const next = JSON.parse(raw) as PrintPayload;
      if (Array.isArray(next.labels) && next.labels.length > 0) {
        window.setTimeout(() => setPayload(next), 0);
        window.setTimeout(() => window.print(), 1000);
      }
    } catch {
      return;
    }
  }, []);

  return (
    <main>
      {payload ? (
        <>
          <div className="item-barcode-print-toolbar">
            <button type="button" onClick={() => window.print()}>Open print dialog</button>
            <button type="button" onClick={() => window.close()}>Close</button>
          </div>
          <ItemBarcodePrintSheet
            labels={payload.labels}
            labelWidthMm={payload.labelWidthMm}
            labelHeightMm={payload.labelHeightMm}
            columns={payload.columns}
            rows={payload.rows}
          />
        </>
      ) : (
        <p>No item barcode labels to print. Return to Inventory and select items first.</p>
      )}
      <style jsx global>{`
        html,
        body {
          margin: 0;
          background: #fff;
        }
        .item-barcode-print-toolbar {
          position: fixed;
          top: 12px;
          right: 12px;
          z-index: 100;
          display: flex;
          gap: 8px;
          padding: 8px;
          border: 1px solid #d7dce5;
          border-radius: 12px;
          background: #fff;
        }
        .item-barcode-print-toolbar button {
          border: 0;
          border-radius: 8px;
          background: #087f83;
          color: #fff;
          padding: 8px 12px;
          font-weight: 700;
          cursor: pointer;
        }
        .item-barcode-print-toolbar button:last-child {
          background: #e5e7eb;
          color: #111827;
        }
        @media print {
          .item-barcode-print-toolbar {
            display: none;
          }
        }
      `}</style>
    </main>
  );
}
