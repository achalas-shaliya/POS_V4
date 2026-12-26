"use client";

import { useCallback, useEffect, useState } from "react";
import { useEffect as useBarcodeEffect, useRef } from "react";
import { createPortal } from "react-dom";
import JsBarcode from "jsbarcode";
import { api, type PrintJobRecord, type SaleReceipt, type RepairJobDetail, type ThirdPartyBillRecord } from "@/lib/api";
import { ReceiptModal } from "@/components/pos/receipt-modal";
import { RepairReceiptModal } from "@/components/repair/repair-receipt-modal";

const DATE_FMT = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

export function PrintQueueScreen() {
  const [status, setStatus] = useState<"PENDING" | "PRINTED" | "CANCELLED">("PENDING");
  const [billTypeFilter, setBillTypeFilter] = useState<"ALL" | PrintJobRecord["billType"]>("ALL");
  const [jobs, setJobs] = useState<PrintJobRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saleReceipt, setSaleReceipt] = useState<SaleReceipt | null>(null);
  const [repairJob, setRepairJob] = useState<RepairJobDetail | null>(null);
  const [thirdPartyBill, setThirdPartyBill] = useState<ThirdPartyBillRecord | null>(null);
  const [printingJobId, setPrintingJobId] = useState<string | null>(null);

  const loadJobs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setJobs(await api.listPrintJobs(status));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load print queue");
    } finally {
      setLoading(false);
    }
  }, [status]);

  useEffect(() => { void loadJobs(); }, [loadJobs]);

  useEffect(() => {
    if (status !== "PENDING") return;
    const timer = window.setInterval(() => void loadJobs(), 5000);
    return () => window.clearInterval(timer);
  }, [loadJobs, status]);

  const printJob = async (job: PrintJobRecord) => {
    setPrintingJobId(job.id);
    setError(null);
    try {
      if (job.billType === "POS") {
        setSaleReceipt(await api.getSaleById(job.entityId));
      } else if (job.billType === "REPAIR") {
        setRepairJob(await api.getRepairJob(job.entityId));
      } else {
        setThirdPartyBill(await api.getThirdPartyBill(job.entityId));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to open bill for printing");
      setPrintingJobId(null);
    }
  };

  const markPrinted = async (jobId: string) => {
    try {
      await api.markPrintJobPrinted(jobId);
      setPrintingJobId(null);
      await loadJobs();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to mark bill printed");
    }
  };

  const cancelJob = async (jobId: string) => {
    if (!window.confirm("Cancel this print job?")) return;
    try {
      await api.cancelPrintJob(jobId);
      await loadJobs();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to cancel print job");
    }
  };

  const visibleJobs = jobs.filter((job) => billTypeFilter === "ALL" || job.billType === billTypeFilter);

  return (
    <>
      <div className="space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="font-mono text-xs uppercase tracking-[0.18em] text-muted">Main printer</p>
            <h2 className="mt-1 text-lg font-bold">Print Queue</h2>
          </div>
          <div className="flex rounded-xl border border-line bg-surface p-0.5">
            {(["PENDING", "PRINTED", "CANCELLED"] as const).map((item) => (
              <button key={item} type="button" onClick={() => setStatus(item)} className={`rounded-lg px-3 py-2 text-xs font-semibold ${status === item ? "bg-white text-ink shadow-sm" : "text-muted"}`}>{item === "PENDING" ? "Pending" : item === "PRINTED" ? "Printed" : "Cancelled"}</button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap rounded-xl border border-line bg-surface p-0.5 sm:w-fit">
          {([
            ["ALL", "All bills"],
            ["POS", "POS bills"],
            ["REPAIR", "Repair bills"],
            ["THIRD_PARTY", "Third-party bills"],
          ] as const).map(([type, label]) => (
            <button key={type} type="button" onClick={() => setBillTypeFilter(type)} className={`rounded-lg px-3 py-2 text-xs font-semibold transition ${billTypeFilter === type ? "bg-white text-ink shadow-sm" : "text-muted hover:text-ink"}`}>
              {label}
            </button>
          ))}
        </div>

        {error && <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700">{error}</p>}

        <div className="card overflow-hidden p-0">
          {loading ? <p className="p-6 text-sm text-muted">Loading print queue…</p> : visibleJobs.length === 0 ? (
            <p className="p-6 text-sm text-muted">No {status.toLowerCase()} {billTypeFilter === "ALL" ? "" : `${billTypeFilter === "THIRD_PARTY" ? "third-party" : billTypeFilter.toLowerCase()} `}print jobs.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="border-b border-line bg-surface text-left text-xs uppercase tracking-[0.12em] text-muted"><th className="px-4 py-3">Bill</th><th className="px-4 py-3">Type</th><th className="px-4 py-3">Outlet</th><th className="px-4 py-3">Requested by</th><th className="px-4 py-3">Created</th><th className="px-4 py-3 text-right">Action</th></tr></thead>
                <tbody className="divide-y divide-line">
                  {visibleJobs.map((job) => (
                    <tr key={job.id} className="bg-white">
                      <td className="px-4 py-3 font-mono text-xs">{job.billNo}</td>
                      <td className="px-4 py-3">{job.billType === "THIRD_PARTY" ? "Third-party" : job.billType}</td>
                      <td className="px-4 py-3">{job.outlet.name}</td>
                      <td className="px-4 py-3">{job.requestedBy.fullName}</td>
                      <td className="px-4 py-3 text-xs text-muted">{DATE_FMT(job.createdAt)}</td>
                      <td className="px-4 py-3 text-right">
                        {status === "PENDING" ? (
                          <div className="flex justify-end gap-2">
                            <button type="button" onClick={() => printJob(job)} className="rounded-xl bg-brand px-3 py-2 text-xs font-semibold text-white">Print</button>
                            <button type="button" onClick={() => cancelJob(job.id)} className="rounded-xl border border-line px-3 py-2 text-xs font-semibold">Cancel</button>
                          </div>
                        ) : job.printedBy ? (
                          <span className="text-xs text-muted">{job.printedBy.fullName}</span>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {printingJobId && saleReceipt && (
        <ReceiptModal receipt={saleReceipt} onClose={() => { setSaleReceipt(null); setPrintingJobId(null); }} onPrinted={() => markPrinted(printingJobId)} />
      )}
      {printingJobId && repairJob && (
        <RepairReceiptModal job={repairJob} onClose={() => { setRepairJob(null); setPrintingJobId(null); }} onPrinted={() => markPrinted(printingJobId)} />
      )}
      {printingJobId && thirdPartyBill && (
        <ThirdPartyReceiptModal bill={thirdPartyBill} onPrinted={() => markPrinted(printingJobId)} onClose={() => { setThirdPartyBill(null); setPrintingJobId(null); }} />
      )}
    </>
  );
}

function ThirdPartyReceiptModal({ bill, onPrinted, onClose }: { bill: ThirdPartyBillRecord; onPrinted: () => void; onClose: () => void }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const print = () => {
    window.print();
  };
  const date = new Date(bill.createdAt);

  return (
    <>
      <style>{`@page{size:80mm auto;margin:0}@media print{body>*:not(#third-party-print){display:none!important}#third-party-print{display:block!important}#third-party-print *{-webkit-print-color-adjust:exact;print-color-adjust:exact}#third-party-print::after{content:"";display:block;height:8mm}html,body{width:80mm;margin:0;padding:0}}#third-party-print{display:none}`}</style>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4 print:hidden">
        <div className="w-full max-w-sm rounded-[28px] bg-white p-5 shadow-2xl">
          <h2 className="text-base font-bold">Third-party Bill Preview</h2>
          {!bill.outlet.logoUrl && !bill.outlet.address && !bill.outlet.phone && (
            <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800 print:hidden">
              No logo, address, or phone is configured for this outlet. Add its branding in Admin → Outlet Management.
            </p>
          )}
              <div className="mt-4 max-h-[65vh] overflow-y-auto rounded-2xl border border-line bg-white px-6 py-5 font-mono text-xs">
            <ThirdPartyReceiptBody bill={bill} date={date} />
          </div>
          <div className="mt-4 flex gap-2"><button type="button" onClick={print} className="btn-primary flex-1">Print</button><button type="button" onClick={onPrinted} className="btn-secondary flex-1">Mark printed</button><button type="button" onClick={onClose} className="btn-secondary">Close</button></div>
        </div>
      </div>
      {mounted && createPortal(
        <div id="third-party-print" style={{ fontFamily: "monospace", fontSize: "12.5px", width: "72.1mm", color: "#000", margin: "0 auto", padding: "2mm 0", boxSizing: "border-box" }}>
          <ThirdPartyReceiptBody bill={bill} date={date} />
        </div>,
        document.body,
      )}
    </>
  );
}

function ThirdPartyReceiptBody({
  bill,
  date,
}: {
  bill: ThirdPartyBillRecord;
  date: Date;
}) {
  const money = (value: number | string) => `Rs. ${Number(value).toFixed(2)}`;
  return (
    <div className="space-y-3">
      <div className="text-center">
        {bill.outlet.logoUrl && <img src={bill.outlet.logoUrl} alt={`${bill.outlet.name} logo`} className="mx-auto object-contain" style={{ height: "32mm", width: "48mm", maxWidth: "48mm" }} />}
        <p className="text-lg font-bold uppercase leading-tight">{bill.outlet.name}</p>
        {bill.outlet.address && <p className="mt-1 text-xs font-semibold leading-tight text-black">{bill.outlet.address}</p>}
        {bill.outlet.phone && <p className="mt-0.5 text-xs font-bold text-black">Tel: {bill.outlet.phone}</p>}
      </div>
      <div className="border-t border-dashed border-gray-400" />
      <div className="space-y-0.5">
        <ThirdPartyReceiptRow label="Bill" value={bill.billNo} />
        <ThirdPartyReceiptRow label="Date" value={date.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })} />
        <ThirdPartyReceiptRow label="Time" value={date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })} />
        <ThirdPartyReceiptRow label="Cashier" value={bill.cashier.fullName} />
        <ThirdPartyReceiptRow label="Customer" value={bill.customerName ?? "—"} />
        <ThirdPartyReceiptRow label="Provider" value={bill.provider} />
        <ThirdPartyReceiptRow label="Account" value={bill.accountRef ?? "—"} />
        <ThirdPartyReceiptRow label="Reference" value={bill.referenceNo ?? "—"} />
      </div>
      <div className="border-t border-dashed border-gray-400" />
      <div className="space-y-0.5">
        <ThirdPartyReceiptRow label="Bill amount" value={money(bill.billAmount)} />
        <ThirdPartyReceiptRow label="Service fee" value={money(bill.feeAmount)} />
        <div className="flex justify-between border-t border-black pt-1 text-sm font-bold"><span>TOTAL</span><span>{money(bill.totalAmount)}</span></div>
        <ThirdPartyReceiptRow label="Payment" value={bill.method} />
      </div>
      {bill.note && <p className="text-center text-gray-500">{bill.note}</p>}
      <div className="border-t border-dashed border-gray-400" />
      <ThirdPartyReceiptBarcode value={bill.billNo} />
      <div className="border-t border-dashed border-gray-400" />
      <p className="text-center text-gray-400">Thank you for your payment!</p>
      <p className="text-center text-[10px] text-gray-500">System by Sudo Solutions (Pvt) Ltd.</p>
      <div className="border-t-2 border-dashed border-black" />
    </div>
  );
}

function ThirdPartyReceiptBarcode({ value }: { value: string }) {
  const svgRef = useRef<SVGSVGElement>(null);
  useBarcodeEffect(() => {
    if (!svgRef.current) return;
    JsBarcode(svgRef.current, value, {
      format: "CODE128",
      width: 1.5,
      height: 38,
      displayValue: true,
      fontSize: 10,
      margin: 0,
      background: "#ffffff",
      lineColor: "#000000",
    });
  }, [value]);
  return <svg ref={svgRef} className="w-full" />;
}

function ThirdPartyReceiptRow({ label, value }: { label: string; value: string }) {
  return <div className="flex justify-between gap-2"><span className="shrink-0 text-gray-500">{label}</span><span className="break-all text-right">{value}</span></div>;
}
