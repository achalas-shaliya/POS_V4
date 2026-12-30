"use client";

import { useEffect, useState } from "react";
import { Printer, RefreshCw, X } from "lucide-react";
import { api, type QrStickerBatch } from "@/lib/api";
import { QuadQrPrintSheet } from "./quad-qr-print-sheet";

type QrStickerModalProps = {
  open: boolean;
  onClose: () => void;
};

export function QrStickerModal({ open, onClose }: QrStickerModalProps) {
  const [stickerCount, setStickerCount] = useState("1");
  const [codesPerSticker, setCodesPerSticker] = useState("4");
  const [columns, setColumns] = useState("2");
  const [rows, setRows] = useState("2");
  const [widthMm, setWidthMm] = useState("40");
  const [heightMm, setHeightMm] = useState("30");
  const [prefix, setPrefix] = useState("REP");
  const [padLength, setPadLength] = useState("10");
  const [batch, setBatch] = useState<QrStickerBatch | null>(null);
  const [reprintBatchId, setReprintBatchId] = useState("");
  const [transport, setTransport] = useState<"bridge" | "browser">("browser");
  const [printerName, setPrinterName] = useState(
    process.env.NEXT_PUBLIC_QR_USB_PRINTER_NAME ?? "Xprinter XP-365B",
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
  }, [open]);

  if (!open) return null;

  const allocateBatch = async () => {
    const count = Number(stickerCount);
    if (!Number.isInteger(count) || count < 1 || count > 1000) {
      setError("Sticker count must be between 1 and 1000.");
      return;
    }
    const codes = Number(codesPerSticker);
    if (!Number.isInteger(codes) || codes < 1 || codes > 100) {
      setError("QR codes per sticker must be between 1 and 100.");
      return;
    }
    const columnCount = Number(columns);
    const rowCount = Number(rows);
    if (!Number.isInteger(columnCount) || !Number.isInteger(rowCount) ||
      columnCount < 1 || rowCount < 1 || columnCount * rowCount !== codes) {
      setError("Columns × rows must equal QR codes per sticker.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const next = await api.createQrStickerBatch({
        stickerCount: count,
        codesPerSticker: Number(codesPerSticker) || 4,
        columns: Number(columns) || 2,
        rows: Number(rows) || 2,
        widthMm: Number(widthMm) || 40,
        heightMm: Number(heightMm) || 30,
        prefix: (prefix.trim().replace(/-+$/, "") || "REP"),
        padLength: Number(padLength) || 10,
      });
      setBatch(next);
      setReprintBatchId(next.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to allocate QR sticker batch");
    } finally {
      setBusy(false);
    }
  };

  const loadReprintBatch = async () => {
    if (!reprintBatchId.trim()) {
      setError("Enter a batch ID to reprint.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      setBatch(await api.getQrStickerBatch(reprintBatchId.trim()));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load QR sticker batch");
    } finally {
      setBusy(false);
    }
  };

  const print = async () => {
    if (!batch) {
      setError("Allocate or load a batch before printing.");
      return;
    }
    setError(null);
    if (transport === "browser") {
      sessionStorage.setItem(
        "pos.qrStickerPrint",
        JSON.stringify({
          sheets: batch.sheets,
          brandName: "SAGARA MOBILE",
          widthMm: Number(batch.widthMm),
          heightMm: Number(batch.heightMm),
          codesPerSticker: batch.codesPerSticker,
          columns: batch.columns,
          rows: batch.rows,
        }),
      );
      const printWindow = window.open(
        "/repair-qr-print",
        "_blank",
        "popup=yes,width=800,height=700",
      );
      if (!printWindow) {
        setError("The browser blocked the sticker print tab. Allow popups and try again.");
      }
      return;
    }

    setBusy(true);
    try {
      await api.printQrStickerUsb({
        printerName: printerName.trim(),
        sheets: batch.sheets,
        brandName: "SAGARA MOBILE",
        widthMm: Number(batch.widthMm),
        heightMm: Number(batch.heightMm),
        columns: batch.columns,
        rows: batch.rows,
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? `USB printer unavailable: ${err.message}`
          : "USB printer unavailable.",
      );
    } finally {
      setBusy(false);
    }
  };

  const count = Number(stickerCount);
  const codes = Number(codesPerSticker);
  const totalCodes =
    Number.isInteger(count) && count > 0 && Number.isInteger(codes) && codes > 0
      ? count * codes
      : 0;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/50 p-4" role="dialog" aria-modal="true">
      <div className="max-h-[92vh] w-full max-w-5xl overflow-y-auto rounded-[28px] border border-line bg-white shadow-2xl">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-line bg-white px-5 py-4">
          <div>
            <p className="font-mono text-xs uppercase tracking-[0.18em] text-muted">Repair labels</p>
            <h2 className="mt-1 flex items-center gap-2 text-xl font-bold"><Printer className="h-5 w-5 text-brand" />Repair QR stickers</h2>
          </div>
          <button type="button" onClick={onClose} className="rounded-xl p-2 text-muted hover:bg-surface hover:text-ink" aria-label="Close QR sticker printer">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="grid gap-5 p-5 lg:grid-cols-[320px_minmax(0,1fr)]">
          <div className="space-y-4">
            <div className="rounded-2xl border border-line bg-surface p-4">
              <p className="text-sm font-semibold">New serial batch</p>
              <div className="mt-3 grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="mb-1 block text-xs text-muted">Sticker width (mm)</span>
                  <input type="number" min="1" max="300" step="0.1" value={widthMm} onChange={(event) => setWidthMm(event.target.value)} className="w-full rounded-xl border border-line bg-white px-3 py-2 text-sm" />
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs text-muted">Sticker height (mm)</span>
                  <input type="number" min="1" max="300" step="0.1" value={heightMm} onChange={(event) => setHeightMm(event.target.value)} className="w-full rounded-xl border border-line bg-white px-3 py-2 text-sm" />
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs text-muted">Stickers to print</span>
                  <input type="number" min="1" max="1000" value={stickerCount} onChange={(event) => setStickerCount(event.target.value)} className="w-full rounded-xl border border-line bg-white px-3 py-2 text-sm" />
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs text-muted">QR codes per sticker</span>
                  <input type="number" min="1" max="100" value={codesPerSticker} onChange={(event) => setCodesPerSticker(event.target.value)} className="w-full rounded-xl border border-line bg-white px-3 py-2 text-sm" />
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs text-muted">Rows</span>
                  <input type="number" min="1" max="20" value={rows} onChange={(event) => setRows(event.target.value)} className="w-full rounded-xl border border-line bg-white px-3 py-2 text-sm" />
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs text-muted">Columns</span>
                  <input type="number" min="1" max="20" value={columns} onChange={(event) => setColumns(event.target.value)} className="w-full rounded-xl border border-line bg-white px-3 py-2 text-sm" />
                </label>
                <div className="rounded-xl border border-line bg-white px-3 py-2">
                  <span className="block text-xs text-muted">Total QR codes</span>
                  <strong className="mt-1 block text-lg">{totalCodes}</strong>
                </div>
                <div aria-hidden="true" />
                <label className="block">
                  <span className="mb-1 block text-xs text-muted">Prefix</span>
                  <input value={prefix} maxLength={20} onChange={(event) => setPrefix(event.target.value)} className="w-full rounded-xl border border-line bg-white px-3 py-2 text-sm" />
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs text-muted">Padding</span>
                  <input type="number" min="1" max="20" value={padLength} onChange={(event) => setPadLength(event.target.value)} className="w-full rounded-xl border border-line bg-white px-3 py-2 text-sm" />
                </label>
              </div>
              <button type="button" onClick={allocateBatch} disabled={busy} className="btn-primary mt-3 w-full justify-center">
                Allocate & preview
              </button>
            </div>

            <div className="rounded-2xl border border-line bg-surface p-4">
              <p className="text-sm font-semibold">Reprint existing batch</p>
              <div className="mt-3 flex gap-2">
                <input value={reprintBatchId} onChange={(event) => setReprintBatchId(event.target.value)} className="min-w-0 flex-1 rounded-xl border border-line bg-white px-3 py-2 text-sm" placeholder="Batch ID" />
                <button type="button" onClick={loadReprintBatch} disabled={busy} className="rounded-xl border border-line bg-white px-3 py-2 text-sm font-medium" aria-label="Load batch">
                  <RefreshCw className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="rounded-2xl border border-line bg-surface p-4">
              <p className="text-sm font-semibold">Print transport</p>
              <select value={transport} onChange={(event) => setTransport(event.target.value as "bridge" | "browser")} className="mt-3 w-full rounded-xl border border-line bg-white px-3 py-2 text-sm">
                <option value="browser">Windows Print Dialog (USB printer)</option>
                <option value="bridge">Local USB TSPL Printer</option>
              </select>
              {transport === "bridge" ? (
                <label className="mt-3 block">
                  <span className="mb-1 block text-xs text-muted">Windows printer queue name</span>
                  <input value={printerName} onChange={(event) => setPrinterName(event.target.value)} className="w-full rounded-xl border border-line bg-white px-3 py-2 text-xs" />
                </label>
              ) : null}
              <button type="button" onClick={print} disabled={busy || !batch} className="btn-primary mt-3 w-full justify-center">
                <Printer className="h-4 w-4" /> {transport === "bridge" ? "Print TSPL" : "Open print dialog"}
              </button>
            </div>

            {error ? <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700">{error}</p> : null}
          </div>

          <div className="min-w-0">
            {batch ? (
              <div>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-sm">
                  <div><span className="text-muted">Batch:</span> <span className="font-mono">{batch.id}</span></div>
                  <div className="rounded-xl bg-surface px-3 py-1.5 font-mono text-xs">
                    {batch.sheets[0]?.[0] ?? `${batch.prefix}-${batch.startSerial}`} to {batch.sheets.at(-1)?.at(-1) ?? `${batch.prefix}-${batch.endSerial}`}
                  </div>
                </div>
                <div className="rounded-2xl border border-line bg-slate-100 p-4">
                  <div className="flex flex-wrap gap-4">
                    <QuadQrPrintSheet
                      sheets={batch.sheets}
                      brandName="SAGARA MOBILE"
                      widthMm={Number(batch.widthMm)}
                      heightMm={Number(batch.heightMm)}
                      columns={batch.columns}
                      rows={batch.rows}
                    />
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex min-h-72 items-center justify-center rounded-2xl border border-dashed border-line bg-surface text-sm text-muted">
                Allocate a batch or enter a batch ID to preview labels.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
