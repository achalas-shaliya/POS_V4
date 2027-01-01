"use client";

import { LoadingSkeleton } from "@/components/shared/loading-skeleton";
import { CheckCircle2, Clock3, Printer, ReceiptText, XCircle } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { api, type PrintJobRecord, type SaleReceipt, type RepairJobDetail, type ThirdPartyBillRecord } from "@/lib/api";
import { ReceiptModal } from "@/components/pos/receipt-modal";
import { RepairReceiptModal } from "@/components/repair/repair-receipt-modal";
import { ThirdPartyBillReceiptModal } from "@/components/payments/third-party-bill-receipt-modal";
import { useRealtimeRefresh } from "@/lib/use-realtime-refresh";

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

  const loadJobs = useCallback(async (showLoading = false) => {
    if (showLoading) {
      setLoading(true);
      setError(null);
    }
    try {
      setJobs(await api.listPrintJobs(status));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load print queue");
    } finally {
      if (showLoading) setLoading(false);
    }
  }, [status]);

  useEffect(() => { void loadJobs(true); }, [loadJobs]);
  useRealtimeRefresh(() => { void loadJobs(); });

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
            <h2 className="mt-1 flex items-center gap-2 text-lg font-bold"><Printer className="h-5 w-5 text-brand" aria-hidden="true" />Print Queue</h2>
          </div>
          <div className="flex rounded-xl border border-line bg-surface p-0.5">
            {(["PENDING", "PRINTED", "CANCELLED"] as const).map((item) => (
              <button key={item} type="button" onClick={() => setStatus(item)} className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold ${status === item ? "bg-white text-ink shadow-sm" : "text-muted"}`}>
                {item === "PENDING" ? <Clock3 className="h-3.5 w-3.5" aria-hidden="true" /> : item === "PRINTED" ? <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> : <XCircle className="h-3.5 w-3.5" aria-hidden="true" />}
                {item === "PENDING" ? "Pending" : item === "PRINTED" ? "Printed" : "Cancelled"}
              </button>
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
              <span className="inline-flex items-center gap-1.5"><ReceiptText className="h-3.5 w-3.5" aria-hidden="true" />{label}</span>
            </button>
          ))}
        </div>

        {error && <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700">{error}</p>}

        <div className="card overflow-hidden p-0">
          {loading ? <div className="p-6"><LoadingSkeleton variant="table" rows={5} /></div> : visibleJobs.length === 0 ? (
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
                            <button type="button" onClick={() => printJob(job)} className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-3 py-2 text-xs font-semibold text-white"><Printer className="h-3.5 w-3.5" aria-hidden="true" />Print</button>
                            <button type="button" onClick={() => cancelJob(job.id)} className="inline-flex items-center gap-1.5 rounded-xl border border-line px-3 py-2 text-xs font-semibold"><XCircle className="h-3.5 w-3.5" aria-hidden="true" />Cancel</button>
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
        <ThirdPartyBillReceiptModal bill={thirdPartyBill} onPrinted={() => markPrinted(printingJobId)} onClose={() => { setThirdPartyBill(null); setPrintingJobId(null); }} />
      )}
    </>
  );
}
