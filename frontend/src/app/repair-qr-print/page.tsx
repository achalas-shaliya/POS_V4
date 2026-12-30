"use client";

import { useEffect, useState } from "react";
import { QuadQrPrintSheet } from "@/components/repair/quad-qr-print-sheet";

type PrintPayload = {
  sheets: string[][];
  brandName?: string;
  widthMm?: number;
  heightMm?: number;
  columns?: number;
  rows?: number;
};

export default function RepairQrPrintPage() {
  const [payload, setPayload] = useState<PrintPayload | null>(null);

  useEffect(() => {
    const raw = sessionStorage.getItem("pos.qrStickerPrint");
    if (!raw) return;

    try {
      const next = JSON.parse(raw) as PrintPayload;
      if (Array.isArray(next.sheets) && next.sheets.length > 0) {
        setPayload(next);
        window.setTimeout(() => window.print(), 900);
      }
    } catch {
      setPayload(null);
    }
  }, []);

  return (
    <main>
      {payload ? (
        <>
          <div className="qr-print-toolbar">
            <button type="button" onClick={() => window.print()}>
              Open Windows Print Dialog
            </button>
            <button type="button" onClick={() => window.close()}>
              Close
            </button>
          </div>
          <QuadQrPrintSheet
            sheets={payload.sheets}
            brandName={payload.brandName ?? "SAGARA MOBILE"}
            widthMm={payload.widthMm ?? 40}
            heightMm={payload.heightMm ?? 30}
            columns={payload.columns ?? 2}
            rows={payload.rows ?? 2}
          />
        </>
      ) : (
        <p>No sticker sheets were supplied.</p>
      )}
      <style jsx global>{`
        html,
        body {
          margin: 0;
          background: #fff;
        }
        .qr-print-toolbar {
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
          box-shadow: 0 8px 24px rgba(15, 23, 42, 0.12);
        }
        .qr-print-toolbar button {
          border: 0;
          border-radius: 8px;
          background: #087f83;
          color: #fff;
          padding: 8px 12px;
          font-weight: 700;
          cursor: pointer;
        }
        .qr-print-toolbar button:last-child {
          background: #e5e7eb;
          color: #111827;
        }
        @media print {
          .qr-print-toolbar {
            display: none;
          }
        }
      `}</style>
    </main>
  );
}
