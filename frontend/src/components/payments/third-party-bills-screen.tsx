"use client";

import { LoadingSkeleton } from "@/components/shared/loading-skeleton";
import { useCallback, useEffect, useState } from "react";
import { Building2, CreditCard, ReceiptText, RefreshCw, Wallet } from "lucide-react";
import { api, type OutletRecord, type ThirdPartyBillRecord, type ThirdPartyBillProvider } from "@/lib/api";
import { useRealtimeRefresh } from "@/lib/use-realtime-refresh";

const money = (value: number | string) => `Rs. ${Number(value).toFixed(2)}`;

const DATE_FMT = (iso: string) => new Date(iso).toLocaleString("en-GB", {
  day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
});

export function ThirdPartyBillsScreen() {
  const [outlets, setOutlets] = useState<OutletRecord[]>([]);
  const [outletId, setOutletId] = useState("");
  const [providers, setProviders] = useState<ThirdPartyBillProvider[]>([]);
  const [provider, setProvider] = useState("");
  const [accountName, setAccountName] = useState("");
  const [accountRef, setAccountRef] = useState("");
  const [referenceNo, setReferenceNo] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [billAmount, setBillAmount] = useState("");
  const [feeAmount, setFeeAmount] = useState("");
  const [method, setMethod] = useState<"CASH" | "CARD">("CASH");
  const [note, setNote] = useState("");
  const [bills, setBills] = useState<ThirdPartyBillRecord[]>([]);
  const [selectedBill, setSelectedBill] = useState<ThirdPartyBillRecord | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [sendingWhatsapp, setSendingWhatsapp] = useState(false);
  const [whatsappStatus, setWhatsappStatus] = useState<string | null>(null);

  const loadBills = useCallback(async () => {
    setLoading(true);
    try {
      const result = await api.listThirdPartyBills({ page: 1, limit: 30, ...(outletId ? { outletId } : {}) });
      setBills(result.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load bill payments");
    } finally {
      setLoading(false);
    }
  }, [outletId]);

  useEffect(() => {
    void api.listThirdPartyBillProviders().then(setProviders).catch((err) => setError(err instanceof Error ? err.message : "Failed to load providers"));
    void api.listOutlets().then((data) => {
      setOutlets(data);
      const session = api.getSession();
      const preferred = session?.user.defaultOutletId;
      setOutletId(preferred && data.some((outlet) => outlet.id === preferred) ? preferred : (data[0]?.id ?? ""));
    });
  }, []);

  useEffect(() => { void loadBills(); }, [loadBills]);
  useRealtimeRefresh(() => { void loadBills(); });

  const sendThirdPartyWhatsapp = async () => {
    if (!selectedBill?.customerPhone) {
      setWhatsappStatus("Customer phone is not available.");
      return;
    }
    setSendingWhatsapp(true);
    setWhatsappStatus(null);
    try {
      await api.sendWhatsAppNotification({
        recipientPhone: selectedBill.customerPhone,
        type: "TEST",
        referenceType: "THIRD_PARTY_BILL",
        referenceId: selectedBill.id,
        message: `Third-party Bill Payment\nBill: ${selectedBill.billNo}\nBarcode: ${selectedBill.billNo}\nView barcode: https://barcode.tec-it.com/barcode.ashx?data=${encodeURIComponent(selectedBill.billNo)}&code=Code128\nProvider: ${selectedBill.provider}\nCustomer: ${selectedBill.customerName ?? "—"}\nReference: ${selectedBill.accountRef ?? "—"}\nTotal: Rs. ${Number(selectedBill.totalAmount).toFixed(2)}\nThank you!`,
      });
      setWhatsappStatus("WhatsApp message sent.");
    } catch (err) {
      setWhatsappStatus(err instanceof Error ? err.message : "Failed to send WhatsApp message.");
    } finally {
      setSendingWhatsapp(false);
    }
  };

  const parsedBillAmount = Number(billAmount);
  const parsedFeeAmount = Number(feeAmount) || 0;
  const totalAmount = (Number.isFinite(parsedBillAmount) ? parsedBillAmount : 0) + parsedFeeAmount;

  const submit = async () => {
    if (!outletId || !provider.trim() || !billAmount || parsedBillAmount <= 0) {
      setError("Select an outlet, enter a provider, and enter the bill amount.");
      return;
    }
    if (parsedFeeAmount > parsedBillAmount) {
      setError("Service fee is greater than the bill amount. Check whether the amounts were entered in reverse.");
      return;
    }

    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      const created = await api.createThirdPartyBill({
        outletId,
        provider: provider.trim(),
        accountName: accountName.trim() || undefined,
        accountRef: accountRef.trim() || undefined,
        referenceNo: referenceNo.trim() || undefined,
        customerName: customerName.trim() || undefined,
        customerPhone: customerPhone.trim() || undefined,
        billAmount: parsedBillAmount,
        feeAmount: parsedFeeAmount,
        method,
        note: note.trim() || undefined,
      });
      setSelectedBill(created);
      setProvider("");
      setAccountName("");
      setAccountRef("");
      setReferenceNo("");
      setCustomerName("");
      setCustomerPhone("");
      setBillAmount("");
      setFeeAmount("");
      setNote("");
      setMessage(`Bill payment recorded: ${created.billNo}`);
      await loadBills();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to record bill payment");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid gap-5 xl:h-full xl:grid-cols-[1.05fr_0.95fr] xl:items-stretch xl:overflow-hidden">
      <section className="min-h-0 xl:overflow-y-auto">
        <div className="card p-5">
          <p className="font-mono text-xs uppercase tracking-[0.18em] text-muted">Payments</p>
          <h2 className="mt-1 flex items-center gap-2 text-lg font-bold"><Building2 className="h-5 w-5 text-brand" aria-hidden="true" />Third-party Bill Payment</h2>

          {error && <p className="mt-4 rounded-xl bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700">{error}</p>}
          {message && <p className="mt-4 rounded-xl bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-700">{message}</p>}

          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-xs font-medium text-muted">
              <span>Outlet</span>
              <select value={outletId} onChange={(event) => setOutletId(event.target.value)} className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm text-ink outline-none">
                <option value="">Select outlet</option>
                {outlets.map((outlet) => <option key={outlet.id} value={outlet.id}>{outlet.name}</option>)}
              </select>
            </label>
            <label className="space-y-1 text-xs font-medium text-muted">
              <span>Bill provider</span>
              <select value={provider} onChange={(event) => {
                const providerName = event.target.value;
                setProvider(providerName);
                const selectedProvider = providers.find((item) => item.name === providerName);
                if (selectedProvider) {
                  setFeeAmount(Number(selectedProvider.defaultFee).toFixed(2));
                }
              }} className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm text-ink outline-none">
                <option value="">Select provider</option>
                {providers.map((item) => <option key={item.id} value={item.name}>{item.name}</option>)}
              </select>
            </label>
            <label className="space-y-1 text-xs font-medium text-muted">
              <span>Customer name</span>
              <input value={customerName} onChange={(event) => setCustomerName(event.target.value)} placeholder="Customer name" className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm text-ink outline-none" />
            </label>
            <label className="space-y-1 text-xs font-medium text-muted">
              <span>Customer phone</span>
              <input value={customerPhone} onChange={(event) => setCustomerPhone(event.target.value)} placeholder="Phone number" className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm text-ink outline-none" />
            </label>
            <label className="space-y-1 text-xs font-medium text-muted">
              <span>Account name</span>
              <input value={accountName} onChange={(event) => setAccountName(event.target.value)} placeholder="Optional" className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm text-ink outline-none" />
            </label>
            <label className="space-y-1 text-xs font-medium text-muted">
              <span>{providers.find((item) => item.name === provider)?.referenceLabel ?? "Account / meter / customer number"}</span>
              <input value={accountRef} onChange={(event) => setAccountRef(event.target.value)} placeholder="Reference" className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm text-ink outline-none" />
            </label>
            <label className="space-y-1 text-xs font-medium text-muted">
              <span>Provider reference / bill number</span>
              <input value={referenceNo} onChange={(event) => setReferenceNo(event.target.value)} placeholder="Optional" className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm text-ink outline-none" />
            </label>
            <label className="space-y-1 text-xs font-medium text-muted">
              <span className="flex items-center gap-1.5"><CreditCard className="h-3.5 w-3.5" aria-hidden="true" />Payment method</span>
              <select value={method} onChange={(event) => setMethod(event.target.value as "CASH" | "CARD")} className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm text-ink outline-none">
                <option value="CASH">Cash</option>
                <option value="CARD">Card</option>
              </select>
            </label>
            <label className="space-y-1 text-xs font-medium text-muted">
              <span>Bill amount</span>
              <input type="number" min="0" step="0.01" value={billAmount} onChange={(event) => setBillAmount(event.target.value)} placeholder="0.00" className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm text-ink outline-none" />
            </label>
            <label className="space-y-1 text-xs font-medium text-muted">
              <span>Service fee</span>
              <input type="number" min="0" max={billAmount || undefined} step="0.01" value={feeAmount} onChange={(event) => setFeeAmount(event.target.value)} placeholder="0.00" className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm text-ink outline-none" />
            </label>
          </div>

          <label className="mt-3 block space-y-1 text-xs font-medium text-muted">
            <span>Note</span>
            <textarea value={note} onChange={(event) => setNote(event.target.value)} placeholder="Optional note" className="min-h-20 w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm text-ink outline-none" />
          </label>

          <div className="mt-5 flex items-center justify-between rounded-2xl bg-ink px-4 py-4 text-white">
            <span className="inline-flex items-center gap-2 text-sm text-white/70"><Wallet className="h-4 w-4" aria-hidden="true" />Total collected</span>
            <span className="text-xl font-bold">{money(totalAmount)}</span>
          </div>
          <button type="button" onClick={submit} disabled={saving} className="btn-primary mt-3 w-full disabled:opacity-50">
            <span className="inline-flex items-center justify-center gap-2">{saving ? null : <ReceiptText className="h-4 w-4" aria-hidden="true" />}{saving ? "Recording..." : "Record bill payment"}</span>
          </button>
        </div>
      </section>

      <section className="card flex min-h-0 flex-col p-5 xl:overflow-hidden">
        <div className="flex items-center justify-between">
          <div>
            <p className="font-mono text-xs uppercase tracking-[0.18em] text-muted">Recent</p>
            <h3 className="mt-1 flex items-center gap-2 text-lg font-bold"><ReceiptText className="h-5 w-5 text-brand" aria-hidden="true" />Bill payments</h3>
          </div>
          <button type="button" onClick={loadBills} className="inline-flex items-center gap-1.5 rounded-xl border border-line px-3 py-2 text-xs font-semibold"><RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />Refresh</button>
        </div>

        <div className="mt-4 flex-1 space-y-2 overflow-y-auto">
          {loading ? <div className="p-4"><LoadingSkeleton variant="table" rows={5} /></div> : bills.length === 0 ? <p className="text-sm text-muted">No third-party bill payments found.</p> : bills.map((bill) => (
            <button
              type="button"
              key={bill.id}
              onClick={() => setSelectedBill(bill)}
              className={`flex w-full items-start justify-between rounded-2xl border p-4 text-left transition ${selectedBill?.id === bill.id ? "border-brand bg-brand/5" : "border-line bg-surface hover:border-brand/50"}`}
            >
              <div>
                <p className="font-semibold">{bill.provider}</p>
                <p className="mt-1 font-mono text-xs text-muted">{bill.billNo}</p>
                <p className="mt-1 text-xs text-muted">{bill.customerName ?? bill.accountName ?? "No customer"} · {DATE_FMT(bill.createdAt)}</p>
              </div>
              <div className="text-right">
                <p className="font-semibold">{money(bill.totalAmount)}</p>
                <span className={`mt-2 inline-flex rounded-full px-2 py-1 text-xs font-semibold ${bill.status === "VOIDED" ? "bg-rose-100 text-rose-700" : "bg-emerald-100 text-emerald-700"}`}>{bill.status}</span>
              </div>
            </button>
          ))}
        </div>

        {selectedBill && (
          <div className="mt-4 rounded-2xl border border-line bg-white p-4">
            <p className="font-mono text-xs text-muted">{selectedBill.billNo}</p>
            <h4 className="mt-1 font-semibold">{selectedBill.provider}</h4>
            <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
              <p><span className="text-muted">Bill:</span> {money(selectedBill.billAmount)}</p>
              <p><span className="text-muted">Fee:</span> {money(selectedBill.feeAmount)}</p>
              <p><span className="text-muted">Method:</span> {selectedBill.method}</p>
              <p><span className="text-muted">Total:</span> {money(selectedBill.totalAmount)}</p>
            </div>
            {whatsappStatus && <p className="mt-2 text-xs text-muted">{whatsappStatus}</p>}
            {selectedBill.customerPhone && (
              <button type="button" onClick={sendThirdPartyWhatsapp} disabled={sendingWhatsapp} className="btn-secondary mt-3 w-full disabled:opacity-50">
                {sendingWhatsapp ? "Sending…" : "WhatsApp bill"}
              </button>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
