"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import JsBarcode from "jsbarcode";
import { Building2, CheckCircle2, Printer, X } from "lucide-react";
import type { ThirdPartyBillRecord } from "@/lib/api";

export function ThirdPartyBillReceiptModal({
  bill,
  onPrinted,
  onClose,
}: {
  bill: ThirdPartyBillRecord;
  onPrinted?: () => void;
  onClose: () => void;
}) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const date = new Date(bill.createdAt);

  return (
    <>
      <style>{`@page{size:80mm auto;margin:0}@media print{body>*:not(#third-party-print){display:none!important}#third-party-print{display:block!important}#third-party-print *{-webkit-print-color-adjust:exact;print-color-adjust:exact}#third-party-print::after{content:"";display:block;height:8mm}html,body{width:80mm;margin:0;padding:0}}#third-party-print{display:none}`}</style>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4 print:hidden">
        <div className="w-full max-w-sm rounded-[28px] bg-white p-5 shadow-2xl">
          <h2 className="flex items-center gap-2 text-base font-bold"><Building2 className="h-4 w-4 text-brand" aria-hidden="true" />Third-party Bill Preview</h2>
          {!bill.outlet.logoUrl && !bill.outlet.address && !bill.outlet.phone && (
            <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800 print:hidden">
              No logo, address, or phone is configured for this outlet. Add its branding in Admin → Outlet Management.
            </p>
          )}
          <div className="mt-4 max-h-[65vh] overflow-y-auto rounded-2xl border border-line bg-white px-6 py-5 font-mono text-xs">
            <ThirdPartyReceiptBody bill={bill} date={date} />
          </div>
          <div className="mt-4 flex gap-2">
            <button type="button" onClick={() => window.print()} className="inline-flex items-center justify-center gap-1.5 btn-primary flex-1"><Printer className="h-4 w-4" aria-hidden="true" />Print</button>
            {onPrinted && <button type="button" onClick={onPrinted} className="inline-flex items-center justify-center gap-1.5 btn-secondary flex-1"><CheckCircle2 className="h-4 w-4" aria-hidden="true" />Mark printed</button>}
            <button type="button" onClick={onClose} className="inline-flex items-center justify-center btn-secondary" aria-label="Close preview"><X className="h-4 w-4" aria-hidden="true" /></button>
          </div>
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

function ThirdPartyReceiptBody({ bill, date }: { bill: ThirdPartyBillRecord; date: Date }) {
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
  useEffect(() => {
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