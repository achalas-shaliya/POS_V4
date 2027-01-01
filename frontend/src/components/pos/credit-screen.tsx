"use client";

import { LoadingSkeleton } from "@/components/shared/loading-skeleton";
import { Banknote, ChevronLeft, ChevronRight, CreditCard, History, MessageCircle, ReceiptText, Search, Send } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { api, type SaleReceipt } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { getCreditStatus } from "@/lib/credit";
import { useRealtimeRefresh } from "@/lib/use-realtime-refresh";

const money = (value: number | string) => `Rs. ${Number(value).toFixed(2)}`;

export function CreditScreen() {
  const { hasPermission } = useAuth();
  const [sales, setSales] = useState<SaleReceipt[]>([]);
  const [selected, setSelected] = useState<SaleReceipt | null>(null);
  const [status, setStatus] = useState<"outstanding" | "settled" | "all">("outstanding");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<"CASH" | "CARD">("CASH");
  const [busy, setBusy] = useState(false);
  const [reminder, setReminder] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const result = await api.listCreditSales({ page, limit: 30, search: search.trim(), status });
      setSales(result.data);
      setTotalPages(Math.max(result.meta?.totalPages ?? 1, 1));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load credit sales");
    } finally {
      setLoading(false);
    }
  }, [page, search, status]);

  useEffect(() => { void load(); }, [load]);
  useRealtimeRefresh(() => { void load(); });

  const selectSale = (sale: SaleReceipt) => {
    setSelected(sale);
    setAmount("");
    setReminder(null);
    setError("");
    setMessage("");
  };

  const recordPayment = async () => {
    if (!selected) return;
    const value = Number(amount);
    if (!/^\d+(\.\d{1,2})?$/.test(amount) || value <= 0 || value > Number(selected.creditBalance)) {
      setError("Enter a positive amount no greater than the outstanding balance, with at most two decimal places.");
      return;
    }
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await api.recordSalePayment({ saleId: selected.id, payments: [{ method, amount: value }] });
    } catch (err) {
      setSelected(null);
      setError(`${err instanceof Error ? err.message : "Payment could not be confirmed"}. Refresh the list before trying again.`);
      setBusy(false);
      return;
    }
    setMessage("Payment recorded.");
    setAmount("");
    setReminder(null);
    try {
      setSelected(await api.getSaleById(selected.id));
      await load();
    } catch {
      setSelected(null);
      setError("Payment was recorded, but details could not be refreshed. Reload before recording another payment.");
    } finally {
      setBusy(false);
    }
  };

  const prepareReminder = () => {
    if (!selected?.customer || !selected.creditDueDate) return;
    setError("");
    setMessage("");
    setReminder(`Hello ${selected.customer.name}, this is a reminder that ${money(selected.creditBalance ?? 0)} remains outstanding for receipt ${selected.receiptNo}. The expected settlement date is ${selected.creditDueDate.slice(0, 10)}. Thank you.`);
  };

  const sendReminder = async () => {
    if (!selected?.customer?.phone || !reminder?.trim()) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const current = await api.getSaleById(selected.id);
      if (Number(current.creditBalance) !== Number(selected.creditBalance)) {
        setSelected(current);
        setReminder(null);
        setError("The balance changed. Review the current balance before sending a reminder.");
        return;
      }
      await api.sendWhatsAppNotification({
        recipientPhone: selected.customer.phone,
        message: reminder.trim(),
        type: "POS_BILL",
        referenceType: "SALE",
        referenceId: selected.id,
      });
      setReminder(null);
      setMessage("Reminder submitted to WhatsApp.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to send reminder");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-5 xl:grid-cols-2">
      <section className="card space-y-4 p-5">
        <div>
          <p className="font-mono text-xs uppercase tracking-widest text-muted">Point of Sale</p>
          <h1 className="mt-1 flex items-center gap-2 text-xl font-bold"><CreditCard className="h-5 w-5 text-brand" aria-hidden="true" />Credit Sales</h1>
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          <div className="relative"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden="true" /><input value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder="Search customer, phone or receipt" className="w-full rounded-xl border border-line py-2 pl-10 pr-3 text-sm" /></div>
          <select value={status} onChange={(event) => { setStatus(event.target.value as "outstanding" | "settled" | "all"); setPage(1); }} className="rounded-xl border border-line px-3 py-2 text-sm">
            <option value="outstanding">Outstanding</option>
            <option value="settled">Settled</option>
            <option value="all">All credit sales</option>
          </select>
        </div>
        {loading ? <div className="p-4"><LoadingSkeleton variant="table" rows={5} /></div> : sales.length === 0 ? <p className="text-sm text-muted">No credit sales found.</p> : (
          <div className="space-y-2">
            {sales.map((sale) => {
              const balance = Number(sale.creditBalance ?? 0);
              const due = sale.creditDueDate?.slice(0, 10) ?? "";
              const label = getCreditStatus(sale) ?? "Credit";
              return (
                <button key={sale.id} type="button" onClick={() => selectSale(sale)} className="flex w-full items-center justify-between gap-3 rounded-xl border border-line p-3 text-left hover:bg-surface">
                  <span><span className="block text-sm font-semibold">{sale.customer?.name ?? "Customer"} · {sale.receiptNo}</span><span className="text-xs text-muted">Due {due} · {label}</span></span>
                  <span className="text-sm font-bold">{money(balance)}</span>
                </button>
              );
            })}
          </div>
        )}
        <div className="flex items-center justify-between text-sm">
          <button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)} className="inline-flex items-center gap-1.5 btn-secondary disabled:opacity-50"><ChevronLeft className="h-4 w-4" aria-hidden="true" />Previous</button>
          <span>Page {page} / {totalPages}</span>
          <button type="button" disabled={page >= totalPages} onClick={() => setPage(page + 1)} className="inline-flex items-center gap-1.5 btn-secondary disabled:opacity-50">Next<ChevronRight className="h-4 w-4" aria-hidden="true" /></button>
        </div>
      </section>

      <section className="card space-y-4 p-5">
        <h2 className="flex items-center gap-2 text-lg font-bold"><ReceiptText className="h-5 w-5 text-brand" aria-hidden="true" />Credit details</h2>
        {error && <p role="alert" className="text-sm text-rose-600">{error}</p>}
        {message && <p role="status" className="text-sm text-emerald-700">{message}</p>}
        {!selected ? <p className="text-sm text-muted">Select a credit sale to see its payments.</p> : (
          <>
            <div className="space-y-1 text-sm">
              <p><strong>Receipt:</strong> {selected.receiptNo}</p>
              <p><strong>Customer:</strong> {selected.customer?.name} · {selected.customer?.phone}</p>
              <p><strong>Outlet:</strong> {selected.outlet.name}</p>
              <p><strong>Total:</strong> {money(selected.total)}</p>
              <p><strong>Outstanding:</strong> {money(selected.creditBalance ?? 0)}</p>
              <p><strong>Expected settlement:</strong> {selected.creditDueDate?.slice(0, 10)}</p>
              {selected.creditSettledAt && <p><strong>Settled:</strong> {new Date(selected.creditSettledAt).toLocaleString()}</p>}
            </div>
            <div className="space-y-2 border-t border-line pt-4">
              <h3 className="flex items-center gap-2 font-semibold"><History className="h-4 w-4 text-brand" aria-hidden="true" />Payment history</h3>
              {selected.payments.length === 0 ? <p className="text-sm text-muted">No payments yet.</p> : selected.payments.map((payment) => (
                <p key={payment.id} className="text-sm">{payment.txNo} · {payment.legs.map((leg) => `${leg.method} ${money(leg.amount)}`).join(", ")}</p>
              ))}
            </div>
            {Number(selected.creditBalance) > 0 && hasPermission("payments:create") && (
              <div className="space-y-2 border-t border-line pt-4">
                <h3 className="flex items-center gap-2 font-semibold"><Banknote className="h-4 w-4 text-brand" aria-hidden="true" />Record installment</h3>
                <p className="text-xs text-muted">An open register at this sale’s outlet is required.</p>
                <div className="flex gap-2">
                  <input value={amount} onChange={(event) => setAmount(event.target.value)} inputMode="decimal" placeholder="Amount" className="min-w-0 flex-1 rounded-xl border border-line px-3 py-2 text-sm" />
                  <select value={method} onChange={(event) => setMethod(event.target.value as "CASH" | "CARD")} className="rounded-xl border border-line px-3 py-2 text-sm"><option value="CASH">Cash</option><option value="CARD">Card</option></select>
                  <button type="button" onClick={() => void recordPayment()} disabled={busy} className="inline-flex items-center gap-1.5 btn-primary disabled:opacity-50"><Banknote className="h-4 w-4" aria-hidden="true" />Record</button>
                </div>
              </div>
            )}
            {Number(selected.creditBalance) > 0 && hasPermission("inventory:manage") && (
              <div className="space-y-2 border-t border-line pt-4">
                {reminder === null ? <button type="button" onClick={prepareReminder} className="inline-flex items-center gap-2 btn-secondary"><MessageCircle className="h-4 w-4" aria-hidden="true" />Review WhatsApp reminder</button> : (
                  <>
                    <p className="text-sm">To: {selected.customer?.phone}</p>
                    <textarea value={reminder} onChange={(event) => setReminder(event.target.value)} maxLength={4000} className="min-h-32 w-full rounded-xl border border-line p-3 text-sm" />
                    <p className="text-xs text-muted">Free-text messages may be rejected outside WhatsApp’s customer-service window.</p>
                    <div className="flex gap-2"><button type="button" onClick={() => void sendReminder()} disabled={busy || !reminder.trim()} className="inline-flex items-center gap-1.5 btn-primary disabled:opacity-50"><Send className="h-4 w-4" aria-hidden="true" />Send reminder</button><button type="button" onClick={() => setReminder(null)} className="btn-secondary">Cancel</button></div>
                  </>
                )}
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}
