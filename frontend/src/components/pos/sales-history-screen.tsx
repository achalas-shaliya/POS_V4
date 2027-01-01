"use client";

import { LoadingSkeleton } from "@/components/shared/loading-skeleton";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Building2, History, ReceiptText, Search, Wrench } from "lucide-react";
import { api, type OutletRecord, type RepairJobDetail, type RepairJobSummary, type RepairPaymentSummary, type SaleReceipt, type ThirdPartyBillRecord } from "@/lib/api";
import { getCreditStatus } from "@/lib/credit";
import { ReceiptModal } from "./receipt-modal";
import { RepairReceiptModal } from "@/components/repair/repair-receipt-modal";
import { ThirdPartyBillReceiptModal } from "@/components/payments/third-party-bill-receipt-modal";
import { CameraBarcodeScannerModal } from "./camera-barcode-scanner-modal";
import { BarcodeIconButton } from "@/components/shared/barcode-icon-button";
import { useBarcodeScanner } from "@/lib/use-barcode-scanner";
import { useRealtimeRefresh } from "@/lib/use-realtime-refresh";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
const money = (v: number | string) => `Rs. ${Number(v).toFixed(2)}`;

const DATE_FMT = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------
export function SalesHistoryScreen() {
  const session = api.getSession();

  // filters
  const [outlets, setOutlets] = useState<OutletRecord[]>([]);
  const [outletId, setOutletId] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [search, setSearch] = useState("");
  const [billType, setBillType] = useState<"POS" | "REPAIR" | "THIRD_PARTY">("POS");
  const [repairJobs, setRepairJobs] = useState<RepairJobSummary[]>([]);
  const [selectedRepairId, setSelectedRepairId] = useState<string | null>(null);
  const [repairDetail, setRepairDetail] = useState<RepairJobDetail | null>(null);
  const [repairSummary, setRepairSummary] = useState<RepairPaymentSummary | null>(null);
  const [repairDetailLoading, setRepairDetailLoading] = useState(false);
  const [page, setPage] = useState(1);
  const LIMIT = 30;

  // data
  const [sales, setSales] = useState<SaleReceipt[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // detail
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<SaleReceipt | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [reprintReceipt, setReprintReceipt] = useState<SaleReceipt | null>(null);
  const [reprintRepairJob, setReprintRepairJob] = useState<RepairJobDetail | null>(null);
  const [thirdPartyBills, setThirdPartyBills] = useState<ThirdPartyBillRecord[]>([]);
  const [selectedThirdPartyId, setSelectedThirdPartyId] = useState<string | null>(null);
  const [reprintThirdPartyBill, setReprintThirdPartyBill] = useState<ThirdPartyBillRecord | null>(null);

  // void
  const [voidReason, setVoidReason] = useState("");
  const [voiding, setVoiding] = useState(false);
  const [voidError, setVoidError] = useState<string | null>(null);
  const [cameraScannerOpen, setCameraScannerOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useBarcodeScanner({
    enabled: !!session,
    targetRef: searchInputRef,
    onScan: (code) => {
      setSearch(code);
      setPage(1);
    },
  });

  // ---------------------------------------------------------------------------
  // Load
  // ---------------------------------------------------------------------------
  useEffect(() => {
    void api.listOutlets().then((data) => setOutlets(data));
  }, []);

  const loadSales = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params: Parameters<typeof api.listSales>[0] = {
        page,
        limit: LIMIT,
        ...(search.trim() && { search: search.trim() }),
        ...(outletId && { outletId }),
        ...(fromDate && { fromDate: new Date(fromDate).toISOString() }),
        ...(toDate && { toDate: new Date(`${toDate}T23:59:59`).toISOString() }),
      };
      const result = await api.listSales(params);
      setSales(result.data);
      setTotal(result.meta?.total ?? result.data.length);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load sales");
    } finally {
      setLoading(false);
    }
  }, [outletId, fromDate, toDate, search, page]);

  const loadRepairHistory = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await api.listRepairJobs({
        page,
        limit: LIMIT,
        paidOnly: "true",
        ...(outletId && { outletId }),
        ...(search.trim() && { search: search.trim() }),
        ...(fromDate && { fromDate: new Date(fromDate).toISOString() }),
        ...(toDate && { toDate: new Date(`${toDate}T23:59:59`).toISOString() }),
      });
      setRepairJobs(result.data);
      setTotal(result.meta?.total ?? result.data.length);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load repair history");
    } finally {
      setLoading(false);
    }
  }, [outletId, search, fromDate, toDate, page]);

  const loadThirdPartyHistory = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await api.listThirdPartyBills({
        page,
        limit: LIMIT,
        ...(outletId && { outletId }),
        ...(search.trim() && { search: search.trim() }),
        ...(fromDate && { fromDate: new Date(fromDate).toISOString() }),
        ...(toDate && { toDate: new Date(`${toDate}T23:59:59`).toISOString() }),
      });
      setThirdPartyBills(result.data);
      setTotal(result.meta?.total ?? result.data.length);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load third-party bills");
    } finally {
      setLoading(false);
    }
  }, [outletId, search, fromDate, toDate, page]);

  useEffect(() => {
    if (billType === "POS") void loadSales();
    if (billType === "REPAIR") void loadRepairHistory();
    if (billType === "THIRD_PARTY") void loadThirdPartyHistory();
  }, [billType, loadSales, loadRepairHistory, loadThirdPartyHistory]);

  useRealtimeRefresh(() => {
    if (billType === "POS") void loadSales();
    if (billType === "REPAIR") void loadRepairHistory();
    if (billType === "THIRD_PARTY") void loadThirdPartyHistory();
  });

  // Filter the returned page defensively; the API also performs server-side partial matching.
  const filteredSales = sales.filter((sale) => {
    const searchLower = search.toLowerCase();
    return (
      sale.receiptNo.toLowerCase().includes(searchLower) ||
      sale.customer?.name.toLowerCase().includes(searchLower) ||
      sale.customer?.phone.toLowerCase().includes(searchLower) ||
      sale.cashier?.fullName.toLowerCase().includes(searchLower)
    );
  });

  const openDetail = async (id: string) => {
    setSelectedId(id);
    setDetail(null);
    setVoidReason("");
    setVoidError(null);
    setDetailLoading(true);
    try {
      const data = await api.getSaleById(id);
      setDetail(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load sale detail");
    } finally {
      setDetailLoading(false);
    }
  };

  const openRepairDetail = async (id: string) => {
    setSelectedRepairId(id);
    setSelectedId(null);
    setSelectedThirdPartyId(null);
    setRepairDetail(null);
    setRepairSummary(null);
    setVoidReason("");
    setVoidError(null);
    setRepairDetailLoading(true);
    try {
      const [job, summary] = await Promise.all([api.getRepairJob(id), api.getRepairPaymentSummary(id)]);
      setRepairDetail(job);
      setRepairSummary(summary);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load repair payments");
    } finally {
      setRepairDetailLoading(false);
    }
  };

  const handleVoidRepairPayment = async (paymentId: string) => {
    if (!selectedRepairId || !voidReason.trim()) return;
    setVoiding(true);
    setVoidError(null);
    try {
      await api.voidRepairPayment(paymentId, { reason: voidReason.trim() });
      const [job, summary] = await Promise.all([api.getRepairJob(selectedRepairId), api.getRepairPaymentSummary(selectedRepairId)]);
      setRepairDetail(job);
      setRepairSummary(summary);
      await loadRepairHistory();
      setVoidReason("");
    } catch (err) {
      setVoidError(err instanceof Error ? err.message : "Failed to void repair payment");
    } finally {
      setVoiding(false);
    }
  };

  const handleVoidThirdPartyBill = async (id: string) => {
    if (!voidReason.trim()) return;
    setVoiding(true);
    setVoidError(null);
    try {
      await api.voidThirdPartyBill(id, { reason: voidReason.trim() });
      setVoidReason("");
      await loadThirdPartyHistory();
    } catch (err) {
      setVoidError(err instanceof Error ? err.message : "Failed to void third-party bill");
    } finally {
      setVoiding(false);
    }
  };

  const handleVoid = async () => {
    if (!detail || !voidReason.trim()) return;
    setVoiding(true);
    setVoidError(null);
    try {
      const updated = await api.voidSale(detail.id, { reason: voidReason.trim() });
      setDetail(updated);
      await loadSales();
    } catch (err) {
      setVoidError(err instanceof Error ? err.message : "Failed to void sale");
    } finally {
      setVoiding(false);
    }
  };

  const totalPages = Math.ceil(total / LIMIT);
  const displaySales = filteredSales;
  const displayRepairJobs = repairJobs;
  const visibleCount = billType === "POS" ? displaySales.length : billType === "REPAIR" ? displayRepairJobs.length : thirdPartyBills.length;
  const selectBillType = (type: "POS" | "REPAIR" | "THIRD_PARTY") => {
    setBillType(type);
    setPage(1);
    setSelectedId(null);
    setSelectedRepairId(null);
    setSelectedThirdPartyId(null);
  };
  const canManage = session?.user?.permissions?.includes("sales:manage") ?? false;

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------
  return (
    <div className="relative grid min-w-0 grid-cols-1 gap-5 md:h-full xl:grid-cols-[minmax(0,1.3fr)_minmax(0,0.9fr)] xl:items-stretch xl:overflow-hidden">
      {/* ── Left: list ── */}
      <section className="flex min-w-0 flex-col gap-4">
        {/* Toolbar */}
        <div className="card space-y-3 p-4">
          <div>
            <p className="font-mono text-xs uppercase tracking-[0.18em] text-muted">Point of Sale</p>
            <h2 className="mt-0.5 flex items-center gap-2 text-lg font-bold"><History className="h-5 w-5 text-brand" aria-hidden="true" />Sales History</h2>
          </div>
          <div className="flex rounded-xl border border-line bg-surface p-0.5">
            <button type="button" onClick={() => selectBillType("POS")} className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold ${billType === "POS" ? "bg-white text-ink shadow-sm" : "text-muted"}`}><ReceiptText className="h-3.5 w-3.5" aria-hidden="true" />POS bills</button>
            <button type="button" onClick={() => selectBillType("REPAIR")} className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold ${billType === "REPAIR" ? "bg-white text-ink shadow-sm" : "text-muted"}`}><Wrench className="h-3.5 w-3.5" aria-hidden="true" />Repair bills</button>
            <button type="button" onClick={() => selectBillType("THIRD_PARTY")} className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold ${billType === "THIRD_PARTY" ? "bg-white text-ink shadow-sm" : "text-muted"}`}><Building2 className="h-3.5 w-3.5" aria-hidden="true" />Third-party bills</button>
          </div>
          <div className="relative">
            <input
              ref={searchInputRef}
              type="text"
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              placeholder="Search by bill or job number, customer, staff, device, or scan barcode…"
              className="w-full rounded-xl border border-line bg-surface py-2.5 pl-10 pr-11 text-sm outline-none"
            />
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden="true" />
            <div className="absolute right-1.5 top-1/2 -translate-y-1/2">
              <BarcodeIconButton onClick={() => setCameraScannerOpen(true)} label="Scan bill barcode" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <select
              value={outletId}
              onChange={(e) => { setOutletId(e.target.value); setPage(1); }}
              className="col-span-2 h-10 self-end rounded-xl border border-line bg-surface px-3 text-sm outline-none sm:col-span-1"
            >
              <option value="">All outlets</option>
              {outlets.map((o) => (
                <option key={o.id} value={o.id}>{o.name}</option>
              ))}
            </select>
            <fieldset aria-label="Bill date range" className="col-span-2 min-w-0 space-y-1.5 sm:col-span-3">
              <div className="grid grid-cols-2 gap-2">
                <label className="min-w-0 space-y-1 text-xs font-medium text-muted">
                  <span className="block">From date</span>
                  <input
                    type="date"
                    value={fromDate}
                    onChange={(e) => { setFromDate(e.target.value); setPage(1); }}
                    aria-label="Bill date from"
                    className="h-10 w-full min-w-0 rounded-xl border border-line bg-surface px-3 text-sm text-ink outline-none"
                  />
                </label>
                <label className="min-w-0 space-y-1 text-xs font-medium text-muted">
                  <span className="block">To date</span>
                  <input
                    type="date"
                    value={toDate}
                    onChange={(e) => { setToDate(e.target.value); setPage(1); }}
                    aria-label="Bill date to"
                    className="h-10 w-full min-w-0 rounded-xl border border-line bg-surface px-3 text-sm text-ink outline-none"
                  />
                </label>
              </div>
            </fieldset>
          </div>
        </div>

        {error && (
          <p className="rounded-2xl bg-rose-50 px-4 py-3 text-sm font-medium text-rose-600">{error}</p>
        )}

        {/* Table */}
        <div className="card flex min-h-0 flex-1 flex-col overflow-hidden p-0">
          {loading ? (
            <div className="p-6"><LoadingSkeleton variant="table" rows={5} /></div>
          ) : (
            <div className="flex-1 overflow-x-auto overflow-y-auto">
              <table className="w-full text-sm">
                <thead className="sticky top-0 z-10">
                  <tr className="border-b border-line bg-surface text-left text-xs uppercase tracking-[0.12em] text-muted">
                    <th className="px-4 py-3">Bill / job #</th>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Outlet</th>
                    <th className="px-4 py-3">Staff</th>
                    <th className="px-4 py-3">Customer</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                    <th className="px-4 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {billType === "THIRD_PARTY" ? thirdPartyBills.map((bill) => (
                    <tr key={bill.id} onClick={() => { setSelectedThirdPartyId(bill.id); setSelectedId(null); setSelectedRepairId(null); }} className={`cursor-pointer transition hover:bg-surface ${selectedThirdPartyId === bill.id ? "bg-brand/5" : ""}`}>
                      <td className="px-4 py-3 font-mono text-xs">{bill.billNo}<span className="mt-1 block font-sans text-xs text-muted">{bill.provider}</span></td>
                      <td className="px-4 py-3 text-xs text-muted">{DATE_FMT(bill.createdAt)}</td>
                      <td className="px-4 py-3">{bill.outlet.name}</td>
                      <td className="px-4 py-3">{bill.cashier.fullName}</td>
                      <td className="px-4 py-3 text-muted">{bill.customerName ?? bill.accountName ?? "—"}</td>
                      <td className="px-4 py-3 text-right font-semibold">{money(bill.totalAmount)}</td>
                      <td className="px-4 py-3"><StatusBadge status={bill.status} /></td>
                    </tr>
                  )) : billType === "REPAIR" ? displayRepairJobs.map((job) => (
                    <tr key={job.id} onClick={() => openRepairDetail(job.id)} className={`cursor-pointer transition hover:bg-surface ${selectedRepairId === job.id ? "bg-brand/5" : ""}`}>
                      <td className="px-4 py-3 font-mono text-xs">{job.jobNo}<span className="mt-1 block font-sans text-xs text-muted">{job.deviceBrand} {job.deviceModel}</span></td>
                      <td className="px-4 py-3 text-xs text-muted">{DATE_FMT(job.createdAt)}</td>
                      <td className="px-4 py-3">{job.outlet?.name ?? "—"}</td>
                      <td className="px-4 py-3">{job.createdBy.fullName}</td>
                      <td className="px-4 py-3 text-muted">{job.customer?.name ?? "—"}</td>
                      <td className="px-4 py-3 text-right font-semibold">{money(Number(job.totalCost ?? 0))}</td>
                      <td className="px-4 py-3"><StatusBadge status={job.status} /></td>
                    </tr>
                  )) : displaySales.map((sale) => (
                    <tr key={sale.id} onClick={() => openDetail(sale.id)} className={`cursor-pointer transition hover:bg-surface ${selectedId === sale.id ? "bg-brand/5" : ""}`}>
                      <td className="px-4 py-3 font-mono text-xs">{sale.receiptNo}{sale.creditDueDate && <CreditBadge sale={sale} />}</td>
                      <td className="px-4 py-3 text-xs text-muted">{DATE_FMT(sale.createdAt)}</td>
                      <td className="px-4 py-3">{sale.outlet.name}</td>
                      <td className="px-4 py-3">{sale.cashier.fullName}</td>
                      <td className="px-4 py-3 text-muted">{sale.customer?.name ?? "—"}</td>
                      <td className="px-4 py-3 text-right font-semibold">{money(sale.total)}</td>
                      <td className="px-4 py-3"><StatusBadge status={sale.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {visibleCount === 0 && <p className="p-6 text-sm text-muted">{search || fromDate || toDate || outletId ? "No records match the selected filters." : "No records found."}</p>}
            </div>
          )}

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-line px-4 py-3">
              <p className="text-xs text-muted">
                Page {page} of {totalPages} · {total} records
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                  className="rounded-lg border border-line px-3 py-1.5 text-xs disabled:opacity-40"
                >
                  ← Prev
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="rounded-lg border border-line px-3 py-1.5 text-xs disabled:opacity-40"
                >
                  Next →
                </button>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* ── Right: detail ── */}
      <aside className="min-w-0">
        {billType === "THIRD_PARTY" ? (
          <div className="card space-y-4 p-5">
            {!selectedThirdPartyId ? (
              <p className="text-sm text-muted">Select a third-party bill to view its details.</p>
            ) : (() => {
              const bill = thirdPartyBills.find((item) => item.id === selectedThirdPartyId);
              if (!bill) return <p className="text-sm text-muted">Bill not found.</p>;
              return (
                <>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-mono text-xs text-muted">{bill.billNo}</p>
                      <p className="mt-0.5 text-xs text-muted">{DATE_FMT(bill.createdAt)}</p>
                    </div>
                    {bill.status === "COMPLETED" && (
                      <button type="button" onClick={() => setReprintThirdPartyBill(bill)} className="rounded-xl border border-line px-3 py-1.5 text-xs font-semibold text-ink transition hover:bg-surface">Reprint Bill</button>
                    )}
                  </div>
                  <div className="rounded-2xl border border-line bg-surface p-3 space-y-1 text-xs">
                    <MetaRow label="Outlet" value={bill.outlet.name} />
                    <MetaRow label="Recorded by" value={bill.cashier.fullName} />
                    <MetaRow label="Provider" value={bill.provider} />
                    <MetaRow label="Customer" value={bill.customerName ?? bill.accountName ?? "—"} />
                    {bill.customerPhone && <MetaRow label="Phone" value={bill.customerPhone} />}
                    <MetaRow label="Account" value={bill.accountRef ?? "—"} />
                    <MetaRow label="Reference" value={bill.referenceNo ?? "—"} />
                    <MetaRow label="Status" value={bill.status.replace(/_/g, " ")} />
                  </div>
                  <div>
                    <p className="mb-2 text-xs font-medium uppercase tracking-[0.12em] text-muted">Bill details</p>
                    <div className="space-y-1.5">
                      <div className="flex justify-between rounded-xl border border-line bg-surface px-3 py-2 text-sm"><span>Provider bill amount</span><span className="font-semibold">{money(bill.billAmount)}</span></div>
                      {Number(bill.feeAmount) > 0 && <div className="flex justify-between rounded-xl border border-line bg-surface px-3 py-2 text-sm"><span>Service fee</span><span className="font-semibold">{money(bill.feeAmount)}</span></div>}
                    </div>
                  </div>
                  <div className="rounded-2xl border border-line bg-surface p-3 space-y-1 text-xs">
                    <MetaRow label="Bill amount" value={money(bill.billAmount)} />
                    {Number(bill.feeAmount) > 0 && <MetaRow label="Service fee" value={money(bill.feeAmount)} />}
                    <div className="flex justify-between border-t border-line pt-1 text-sm font-bold text-ink"><span>Total</span><span>{money(bill.totalAmount)}</span></div>
                  </div>
                  <div>
                    <p className="mb-2 text-xs font-medium uppercase tracking-[0.12em] text-muted">Payments</p>
                    <div className="flex justify-between rounded-xl border border-line bg-surface px-3 py-2 text-xs"><span className="font-medium">{bill.method}</span><span>{money(bill.totalAmount)}</span></div>
                  </div>
                  {bill.note && <p className="rounded-xl bg-surface px-3 py-2 text-xs text-muted">Note: {bill.note}</p>}
                  {bill.status === "COMPLETED" && canManage && (
                    <div className="space-y-2 border-t border-line pt-3">
                      <input value={voidReason} onChange={(event) => setVoidReason(event.target.value)} placeholder="Void reason (required)" className="w-full rounded-xl border border-line bg-white px-3 py-2 text-sm outline-none" />
                      {voidError && <p className="text-xs text-rose-600">{voidError}</p>}
                      <button type="button" onClick={() => handleVoidThirdPartyBill(bill.id)} disabled={voiding || !voidReason.trim()} className="w-full rounded-xl border border-rose-300 px-3 py-2 text-sm font-semibold text-rose-600 disabled:opacity-50">{voiding ? "Voiding…" : "Void third-party bill"}</button>
                    </div>
                  )}
                  {bill.status === "VOIDED" && bill.voidReason && <p className="text-xs text-rose-700">Void reason: {bill.voidReason}</p>}
                </>
              );
            })()}
          </div>
        ) : billType === "REPAIR" ? (
          <div className="card space-y-4 p-5">
            {!selectedRepairId ? (
              <p className="text-sm text-muted">Select a repair bill to view and void its payments.</p>
            ) : repairDetailLoading ? (
              <LoadingSkeleton variant="list" rows={3} />
            ) : repairSummary && repairDetail ? (
              <>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-mono text-xs text-muted">{repairDetail.jobNo}</p>
                    <p className="mt-0.5 text-xs text-muted">{DATE_FMT(repairDetail.createdAt)}</p>
                  </div>
                  <button type="button" onClick={() => setReprintRepairJob(repairDetail)} className="rounded-xl border border-line px-3 py-1.5 text-xs font-semibold text-ink transition hover:bg-surface">Reprint Bill</button>
                </div>
                <div className="rounded-2xl border border-line bg-surface p-3 space-y-1 text-xs">
                  <MetaRow label="Outlet" value={repairDetail.outlet?.name ?? "—"} />
                  <MetaRow label="Recorded by" value={repairDetail.createdBy.fullName} />
                  <MetaRow label="Customer" value={repairDetail.customer?.name ?? "—"} />
                  {repairDetail.customer?.phone && <MetaRow label="Phone" value={repairDetail.customer.phone} />}
                  <MetaRow label="Device" value={`${repairDetail.deviceBrand} ${repairDetail.deviceModel}`} />
                  {repairDetail.serialNo && <MetaRow label="Serial / barcode" value={repairDetail.serialNo} />}
                  <MetaRow label="Technician" value={repairDetail.technician?.fullName ?? "Unassigned"} />
                  <MetaRow label="Status" value={repairDetail.status.replace(/_/g, " ")} />
                </div>
                <div>
                  <p className="mb-2 text-xs font-medium uppercase tracking-[0.12em] text-muted">Items</p>
                  <div className="space-y-1.5">
                    {repairDetail.parts.filter((part) => part.used).map((part) => (
                      <div key={part.id} className="flex justify-between rounded-xl border border-line bg-surface px-3 py-2 text-sm">
                        <div><p className="font-medium">{part.item.name}</p><p className="text-xs text-muted">{part.quantity} × {money(part.unitCost)}</p></div>
                        <p className="font-semibold">{money(part.subtotal)}</p>
                      </div>
                    ))}
                    {repairDetail.parts.every((part) => !part.used) && <p className="rounded-xl border border-line bg-surface px-3 py-2 text-sm text-muted">No parts used.</p>}
                    <div className="flex justify-between rounded-xl border border-line bg-surface px-3 py-2 text-sm"><span>Labor</span><span className="font-semibold">{money(repairDetail.laborCost)}</span></div>
                  </div>
                  {repairDetail.problemDesc && <p className="mt-2 rounded-xl bg-surface px-3 py-2 text-xs text-muted">Problem: {repairDetail.problemDesc}</p>}
                </div>
                <div className="rounded-2xl border border-line bg-surface p-3 space-y-1 text-xs">
                  <MetaRow label="Total" value={money(Number(repairSummary.totalCost))} />
                  <MetaRow label="Paid" value={money(Number(repairSummary.totalPaid))} />
                  <div className="flex justify-between border-t border-line pt-1 text-sm font-bold text-ink"><span>Balance</span><span>{money(Number(repairSummary.balance))}</span></div>
                </div>
                <div className="space-y-2">
                  <p className="text-xs font-medium uppercase tracking-[0.12em] text-muted">Payments</p>
                  {repairSummary.transactions.map((transaction) => (
                    <div key={transaction.id} className={`rounded-xl border p-3 ${transaction.status === "VOIDED" ? "border-rose-200 bg-rose-50" : "border-line bg-surface"}`}>
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="font-mono text-xs font-semibold">{transaction.txNo}</p>
                          <p className="mt-1 text-xs text-muted">{DATE_FMT(transaction.createdAt)} · {transaction.createdBy.fullName}</p>
                        </div>
                        <span className={`rounded-full px-2 py-1 text-xs font-semibold ${transaction.status === "VOIDED" ? "bg-rose-100 text-rose-700" : "bg-emerald-100 text-emerald-700"}`}>{transaction.status}</span>
                      </div>
                      <div className="mt-2 flex items-end justify-between gap-3">
                        <p className="text-sm font-bold">{money(Number(transaction.totalAmount))}</p>
                        {transaction.status === "ACTIVE" && canManage && (
                          <button
                            type="button"
                            onClick={() => setVoidReason("")}
                            className="text-xs font-semibold text-rose-600"
                          >
                            Select to void
                          </button>
                        )}
                      </div>
                      <div className="mt-2 space-y-1 border-t border-line pt-2">
                        {transaction.legs.map((leg, index) => <div key={`${transaction.id}-${index}`} className="flex justify-between text-xs"><span>{leg.reference ? `${leg.method} (${leg.reference})` : leg.method}</span><span>{money(leg.amount)}</span></div>)}
                      </div>
                      {transaction.status === "ACTIVE" && canManage && (
                        <div className="mt-3 space-y-2 border-t border-line pt-3">
                          <input
                            value={voidReason}
                            onChange={(event) => setVoidReason(event.target.value)}
                            placeholder="Void reason (required)"
                            className="w-full rounded-xl border border-line bg-white px-3 py-2 text-sm outline-none"
                          />
                          {voidError && <p className="text-xs text-rose-600">{voidError}</p>}
                          <button
                            type="button"
                            onClick={() => handleVoidRepairPayment(transaction.id)}
                            disabled={voiding || !voidReason.trim()}
                            className="w-full rounded-xl border border-rose-300 px-3 py-2 text-sm font-semibold text-rose-600 disabled:opacity-50"
                          >
                            {voiding ? "Voiding…" : "Void repair payment"}
                          </button>
                        </div>
                      )}
                      {transaction.status === "VOIDED" && transaction.voidReason && (
                        <p className="mt-2 text-xs text-rose-700">Void reason: {transaction.voidReason}</p>
                      )}
                    </div>
                  ))}
                  {repairSummary.transactions.length === 0 && <p className="text-sm text-muted">No payment transactions.</p>}
                </div>
              </>
            ) : null}
          </div>
        ) : selectedId ? (
          <div className="card space-y-4 p-5">
            {detailLoading ? (
              <LoadingSkeleton variant="list" rows={3} />
            ) : detail ? (
              <>
                {/* Header */}
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-mono text-xs text-muted">{detail.receiptNo}</p>
                    <p className="mt-0.5 text-xs text-muted">{DATE_FMT(detail.createdAt)}</p>
                  </div>
                  <div className="flex flex-col items-end gap-2">
                    <button
                      type="button"
                      onClick={() => setReprintReceipt(detail)}
                      className="rounded-xl border border-line px-3 py-1.5 text-xs font-semibold text-ink transition hover:bg-surface"
                    >
                      Reprint Bill
                    </button>
                  </div>
                </div>

                {/* Meta */}
                <div className="rounded-2xl border border-line bg-surface p-3 space-y-1 text-xs">
                  <MetaRow label="Outlet" value={detail.outlet.name} />
                  <MetaRow label="Cashier" value={detail.cashier.fullName} />
                  {detail.customer && (
                    <MetaRow label="Customer" value={`${detail.customer.name} · ${detail.customer.phone}`} />
                  )}
                  {detail.creditDueDate && (
                    <>
                      <MetaRow label="Sale type" value={`Credit${getCreditStatus(detail) ? ` · ${getCreditStatus(detail)}` : ""}`} />
                      <MetaRow label="Due date" value={detail.creditDueDate.slice(0, 10)} />
                      {detail.creditBalance != null && <MetaRow label="Outstanding" value={money(detail.creditBalance)} />}
                    </>
                  )}
                  {detail.note && <MetaRow label="Note" value={detail.note} />}
                </div>
                {detail.creditDueDate && (
                  <Link href="/dashboard/credit" className="inline-block text-xs font-semibold text-brand hover:underline">
                    View credit sales
                  </Link>
                )}

                {/* Items */}
                <div>
                  <p className="mb-2 text-xs font-medium uppercase tracking-[0.12em] text-muted">Items</p>
                  <div className="space-y-1.5">
                    {detail.items.map((line) => {
                      const lineTotal = Number(line.unitPrice) * line.quantity - Number(line.discount);
                      return (
                        <div key={line.id} className="flex justify-between rounded-xl border border-line bg-surface px-3 py-2 text-sm">
                          <div>
                            <p className="font-medium leading-snug">{line.item.name}</p>
                            <p className="text-xs text-muted">
                              {line.quantity} × {money(line.unitPrice)}
                              {Number(line.discount) > 0 && ` − ${money(line.discount)}`}
                            </p>
                          </div>
                          <p className="font-semibold">{money(lineTotal)}</p>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Totals */}
                <div className="rounded-2xl border border-line bg-surface p-3 space-y-1 text-xs">
                  <MetaRow label="Subtotal" value={money(detail.subtotal)} />
                  {Number(detail.discountAmt) > 0 && (
                    <MetaRow label="Discount" value={`− ${money(detail.discountAmt)}`} className="text-rose-600" />
                  )}
                  <div className="flex justify-between border-t border-line pt-1 text-sm font-bold text-ink">
                    <span>Total</span>
                    <span>{money(detail.total)}</span>
                  </div>
                </div>

                {/* Payments */}
                <div>
                  <p className="mb-2 text-xs font-medium uppercase tracking-[0.12em] text-muted">Payments</p>
                  <div className="space-y-1">
                    {detail.payments.flatMap((pt) =>
                      pt.legs.map((leg, i) => (
                        <div key={`${pt.id}-${i}`} className="flex justify-between rounded-xl border border-line bg-surface px-3 py-2 text-xs">
                          <span className="font-medium">{leg.reference ? `${leg.method} (${leg.reference})` : leg.method}</span>
                          <span>{money(leg.amount)}</span>
                        </div>
                      )),
                    )}
                  </div>
                </div>

                {/* Void action — managers only, completed only */}
                {canManage && detail.status === "COMPLETED" && !detail.creditDueDate && (
                  <div className="space-y-2 border-t border-line pt-4">
                    <p className="text-xs font-medium uppercase tracking-[0.12em] text-muted">Void Sale</p>
                    <input
                      value={voidReason}
                      onChange={(e) => setVoidReason(e.target.value)}
                      placeholder="Reason for voiding (required)"
                      className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm outline-none"
                    />
                    {voidError && <p className="text-xs text-rose-600">{voidError}</p>}
                    <button
                      type="button"
                      onClick={handleVoid}
                      disabled={voiding || !voidReason.trim()}
                      className="w-full rounded-2xl border border-rose-300 px-4 py-2.5 text-sm font-semibold text-rose-600 transition hover:bg-rose-50 disabled:opacity-50"
                    >
                      {voiding ? "Voiding…" : "Void Sale"}
                    </button>
                  </div>
                )}
              </>
            ) : null}
          </div>
        ) : (
          <div className="card flex flex-col items-center justify-center gap-2 py-12 text-center">
            <p className="text-sm text-muted">Click a sale row to view its details.</p>
          </div>
        )}
      </aside>

      <ReceiptModal
        receipt={reprintReceipt}
        onClose={() => setReprintReceipt(null)}
      />
      <RepairReceiptModal job={reprintRepairJob} onClose={() => setReprintRepairJob(null)} />
      {reprintThirdPartyBill && (
        <ThirdPartyBillReceiptModal bill={reprintThirdPartyBill} onClose={() => setReprintThirdPartyBill(null)} />
      )}
      <CameraBarcodeScannerModal
        open={cameraScannerOpen}
        onClose={() => setCameraScannerOpen(false)}
        onDetected={(code) => {
          setSearch(code);
          setPage(1);
          searchInputRef.current?.focus();
        }}
        title="Scan bill barcode"
      />
    </div>
  );
}

function MetaRow({ label, value, className }: { label: string; value: string; className?: string }) {
  return (
    <div className={`flex justify-between gap-2 ${className ?? ""}`}>
      <span className="text-muted">{label}</span>
      <span className="font-medium text-right">{value}</span>
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const color = ["COMPLETED", "DONE", "DELIVERED"].includes(status)
    ? "bg-emerald-100 text-emerald-700"
    : ["VOIDED", "CANCELLED"].includes(status)
      ? "bg-rose-100 text-rose-700"
      : "bg-amber-100 text-amber-800";
  return <span className={`rounded-full px-2 py-1 text-xs font-semibold ${color}`}>{status.replace(/_/g, " ")}</span>;
}

function CreditBadge({ sale }: { sale: SaleReceipt }) {
  const status = getCreditStatus(sale);
  const color = status === "Overdue"
    ? "bg-rose-100 text-rose-700"
    : status === "Settled" ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-800";
  return (
    <span className={`mt-1 inline-block whitespace-nowrap rounded-full px-2 py-1 text-xs font-semibold ${color}`}>
      Credit{status ? ` · ${status}` : ""}
    </span>
  );
}
