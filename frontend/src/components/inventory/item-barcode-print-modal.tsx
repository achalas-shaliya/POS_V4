"use client";

import { useMemo, useState } from "react";
import { Printer, X } from "lucide-react";
import { ItemBarcodePrintSheet, type ItemBarcodeLabel } from "./item-barcode-print-sheet";

type ItemBarcodePrintModalProps = {
  open: boolean;
  items: ItemBarcodeLabel[];
  onClose: () => void;
};

type PrintPayload = {
  labels: ItemBarcodeLabel[];
  labelWidthMm: number;
  labelHeightMm: number;
  columns: number;
  rows: number;
};

export function ItemBarcodePrintModal({
  open,
  items,
  onClose,
}: ItemBarcodePrintModalProps) {
  const [labelWidthMm, setLabelWidthMm] = useState("40");
  const [labelHeightMm, setLabelHeightMm] = useState("30");
  const [columns, setColumns] = useState("1");
  const [rows, setRows] = useState("1");
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);

  const labels = useMemo(
    () =>
      items.flatMap((item) => {
        const quantity = Number(quantities[item.id] ?? "1");
        if (!Number.isInteger(quantity) || quantity <= 0) return [];
        return Array.from({ length: quantity }, (_, index) => ({
          ...item,
          id: `${item.id}-${index}`,
          quantity: 1,
        }));
      }),
    [items, quantities],
  );

  if (!open) return null;

  const print = () => {
    const width = Number(labelWidthMm);
    const height = Number(labelHeightMm);
    const columnCount = Number(columns);
    const rowCount = Number(rows);

    if (!Number.isFinite(width) || !Number.isFinite(height) ||
      width <= 0 || height <= 0 || width > 300 || height > 300) {
      setError("Enter a valid label width and height in millimeters.");
      return;
    }
    if (!Number.isInteger(columnCount) || !Number.isInteger(rowCount) ||
      columnCount < 1 || rowCount < 1 || columnCount > 20 || rowCount > 20) {
      setError("Rows and columns must be positive whole numbers.");
      return;
    }
    if (labels.length === 0) {
      setError("Enter at least one label for a selected item.");
      return;
    }
    if (labels.length > 5000) {
      setError("Print batches are limited to 5,000 labels.");
      return;
    }

    const payload: PrintPayload = {
      labels,
      labelWidthMm: width,
      labelHeightMm: height,
      columns: columnCount,
      rows: rowCount,
    };
    sessionStorage.setItem("pos.itemBarcodePrint", JSON.stringify(payload));
    const printWindow = window.open(
      "/inventory-barcode-print",
      "_blank",
      "popup=yes,width=900,height=700",
    );
    if (!printWindow) {
      setError("The browser blocked the print tab. Allow popups and try again.");
      return;
    }
    setError(null);
  };

  const totalLabels = items.reduce((total, item) => {
    const quantity = Number(quantities[item.id] ?? "1");
    return total + (Number.isInteger(quantity) && quantity > 0 ? quantity : 0);
  }, 0);

  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-950/50 p-4" role="dialog" aria-modal="true" aria-labelledby="item-barcode-print-title">
      <div className="max-h-[92vh] w-full max-w-5xl overflow-y-auto rounded-[28px] border border-line bg-white shadow-2xl">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-line bg-white px-5 py-4">
          <div>
            <p className="font-mono text-xs uppercase tracking-[0.18em] text-muted">Inventory labels</p>
            <h2 id="item-barcode-print-title" className="mt-1 flex items-center gap-2 text-xl font-bold">
              <Printer className="h-5 w-5 text-brand" aria-hidden="true" />Print item barcodes
            </h2>
          </div>
          <button type="button" onClick={onClose} className="rounded-xl p-2 text-muted hover:bg-surface hover:text-ink" aria-label="Close barcode printer">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="grid gap-5 p-5 lg:grid-cols-[360px_minmax(0,1fr)]">
          <div className="space-y-4">
            <section className="rounded-2xl border border-line bg-surface p-4">
              <h3 className="text-sm font-semibold">Label setup</h3>
              <div className="mt-3 grid grid-cols-2 gap-3">
                <label className="block text-xs text-muted">
                  Label width (mm)
                  <input type="number" min="1" max="300" step="0.1" value={labelWidthMm} onChange={(event) => setLabelWidthMm(event.target.value)} className="mt-1 w-full rounded-xl border border-line bg-white px-3 py-2 text-sm text-ink" />
                </label>
                <label className="block text-xs text-muted">
                  Label height (mm)
                  <input type="number" min="1" max="300" step="0.1" value={labelHeightMm} onChange={(event) => setLabelHeightMm(event.target.value)} className="mt-1 w-full rounded-xl border border-line bg-white px-3 py-2 text-sm text-ink" />
                </label>
                <label className="block text-xs text-muted">
                  Columns per page
                  <input type="number" min="1" max="20" value={columns} onChange={(event) => setColumns(event.target.value)} className="mt-1 w-full rounded-xl border border-line bg-white px-3 py-2 text-sm text-ink" />
                </label>
                <label className="block text-xs text-muted">
                  Rows per page
                  <input type="number" min="1" max="20" value={rows} onChange={(event) => setRows(event.target.value)} className="mt-1 w-full rounded-xl border border-line bg-white px-3 py-2 text-sm text-ink" />
                </label>
              </div>
              <p className="mt-2 text-xs text-muted">
                Paper size sent to print: {Number(columns) * Number(labelWidthMm)} × {Number(rows) * Number(labelHeightMm)} mm
              </p>
            </section>

            <section className="rounded-2xl border border-line bg-surface p-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold">Labels per item</h3>
                <span className="text-xs text-muted">{totalLabels} total</span>
              </div>
              <div className="mt-3 max-h-56 space-y-2 overflow-y-auto">
                {items.map((item) => (
                  <label key={item.id} className="flex items-center justify-between gap-3 rounded-xl border border-line bg-white px-3 py-2">
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium text-ink">{item.name}</span>
                      <span className="block truncate font-mono text-xs text-muted">{item.barcode}</span>
                    </span>
                    <input
                      type="number"
                      min="0"
                      max="1000"
                      aria-label={`Labels for ${item.name}`}
                      value={quantities[item.id] ?? "1"}
                      onChange={(event) => setQuantities((current) => ({ ...current, [item.id]: event.target.value }))}
                      className="w-20 rounded-lg border border-line px-2 py-1.5 text-sm"
                    />
                  </label>
                ))}
              </div>
              <p className="mt-2 text-xs text-muted">Set 0 to skip an item (max 1,000 per item). Items without a barcode print using their SKU.</p>
            </section>

            {error ? <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700">{error}</p> : null}
            <button type="button" onClick={print} className="btn-primary w-full justify-center">
              <Printer className="h-4 w-4" aria-hidden="true" /> Preview & open print dialog
            </button>
          </div>

          <div className="overflow-auto rounded-2xl border border-line bg-slate-100 p-4">
            <p className="mb-3 text-xs font-medium text-muted">Preview (first page)</p>
            {labels.length > 0 ? (
              <div className="origin-top-left scale-[0.65]">
                <ItemBarcodePrintSheet
                  labels={labels.slice(0, Math.max(1, Number(columns) * Number(rows)))}
                  labelWidthMm={Number(labelWidthMm) || 40}
                  labelHeightMm={Number(labelHeightMm) || 30}
                  columns={Number(columns) || 1}
                  rows={Number(rows) || 1}
                />
              </div>
            ) : (
              <div className="flex min-h-48 items-center justify-center text-sm text-muted">Select an item to preview its barcode.</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
