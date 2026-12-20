"use client";

import { useCallback, useEffect, useState } from "react";
import { api, type PrintJobRecord, type SaleReceipt, type RepairJobDetail, type ThirdPartyBillRecord } from "@/lib/api";
import { ReceiptModal } from "@/components/pos/receipt-modal";
import { RepairReceiptModal } from "@/components/repair/repair-receipt-modal";

const DATE_FMT = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

export function PrintQueueScreen() {
  const [status, setStatus] = useState<"PENDING" | "PRINTED" | "CANCELLED">("PENDING");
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

        {error && <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700">{error}</p>}

        <div className="card overflow-hidden p-0">
          {loading ? <p className="p-6 text-sm text-muted">Loading print queue…</p> : jobs.length === 0 ? (
            <p className="p-6 text-sm text-muted">No {status.toLowerCase()} print jobs.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="border-b border-line bg-surface text-left text-xs uppercase tracking-[0.12em] text-muted"><th className="px-4 py-3">Bill</th><th className="px-4 py-3">Type</th><th className="px-4 py-3">Outlet</th><th className="px-4 py-3">Requested by</th><th className="px-4 py-3">Created</th><th className="px-4 py-3 text-right">Action</th></tr></thead>
                <tbody className="divide-y divide-line">
                  {jobs.map((job) => (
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
  const print = () => {
    window.print();
    onPrinted();
  };
  return (
    <>
      <style>{`@page{size:80mm auto;margin:0}@media print{body>*:not(#third-party-print){display:none!important}#third-party-print{display:block!important}}#third-party-print{display:none}`}</style>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4 print:hidden">
        <div className="w-full max-w-sm rounded-[28px] bg-white p-5 shadow-2xl">
          <h2 className="text-base font-bold">Third-party Bill Preview</h2>
          <div className="mt-4 space-y-2 rounded-2xl border border-line p-4 text-sm">
            <p className="font-mono text-xs text-muted">{bill.billNo}</p>
            <p className="font-bold">{bill.provider}</p>
            <p>Customer: {bill.customerName ?? "—"}</p>
            <p>Reference: {bill.accountRef ?? "—"}</p>
            <p>Bill: Rs. {Number(bill.billAmount).toFixed(2)}</p>
            <p>Fee: Rs. {Number(bill.feeAmount).toFixed(2)}</p>
            <p className="text-lg font-bold">Total: Rs. {Number(bill.totalAmount).toFixed(2)}</p>
          </div>
          <div className="mt-4 flex gap-2"><button type="button" onClick={print} className="btn-primary flex-1">Print</button><button type="button" onClick={onPrinted} className="btn-secondary flex-1">Mark printed</button><button type="button" onClick={onClose} className="btn-secondary">Close</button></div>
        </div>
      </div>
      <div id="third-party-print" style={{ width: "72.1mm", margin: "0 auto", fontFamily: "monospace", padding: "2mm 0" }}>
        <div style={{ textAlign: "center", fontWeight: 700 }}>{bill.provider}</div>
        <p>{bill.billNo}</p><p>Customer: {bill.customerName ?? "—"}</p><p>Reference: {bill.accountRef ?? "—"}</p><p>Bill: Rs. {Number(bill.billAmount).toFixed(2)}</p><p>Fee: Rs. {Number(bill.feeAmount).toFixed(2)}</p><p style={{ fontWeight: 700 }}>Total: Rs. {Number(bill.totalAmount).toFixed(2)}</p>
      </div>
    </>
  );
}
