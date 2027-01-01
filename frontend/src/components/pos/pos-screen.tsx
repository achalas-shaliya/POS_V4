"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, type ItemRecord, type OutletRecord, type StockRow, type SaleReceipt, type PriceTierRecord } from "@/lib/api";
import { useBarcodeScanner } from "@/lib/use-barcode-scanner";
import { useRealtimeRefresh } from "@/lib/use-realtime-refresh";
import { CameraBarcodeScannerModal } from "./camera-barcode-scanner-modal";
import { PaymentModal } from "./payment-modal";
import { ReceiptModal } from "./receipt-modal";
import { BarcodeIconButton } from "@/components/shared/barcode-icon-button";
import { LoadingSkeleton } from "@/components/shared/loading-skeleton";
import { CreditCard, Minus, Plus, Search, ShoppingCart, Trash2, Wrench, X } from "lucide-react";

type Product = {
  id: string;
  itemId: string;
  name: string;
  sku: string;
  barcode: string | null;
  price: number;
  discountPrice: number; // max allowed discount per unit
  stock: number;
  category: string;
  type?: ItemRecord["type"];
};

type CartLine = Product & {
  quantity: number;
  discount: number; // flat Rs. amount off the line total
  tierId?: string;  // selected price tier (if any)
  tierLabel?: string;
};

const asMoney = (value: number) => `Rs. ${value.toFixed(2)}`;
const getCartLineKey = (line: Pick<CartLine, "id" | "tierId">) => `${line.id}::${line.tierId ?? "default"}`;

const mapStockToProduct = (row: StockRow): Product => ({
  id: row.id,
  itemId: row.item.id,
  name: row.item.name,
  sku: row.item.sku,
  barcode: row.item.barcode ?? null,
  price: Number(row.item.sellingPrice ?? 0),
  discountPrice: Number(row.item.discountPrice ?? 0),
  stock: row.quantity,
  category: row.item.category?.name ?? "General",
  type: row.item.type,
});

const mapServiceToProduct = (item: ItemRecord): Product => ({
  id: `service:${item.id}`,
  itemId: item.id,
  name: item.name,
  sku: item.sku,
  barcode: item.barcode ?? null,
  price: Number(item.sellingPrice ?? 0),
  discountPrice: Number(item.discountPrice ?? 0),
  stock: 0,
  category: item.category?.name ?? "Services",
  type: "SERVICE",
});

const loadPosProducts = async (outletId: string, search?: string) => {
  const [stockResponse, serviceResponse] = await Promise.all([
    api.getOutletStock(outletId, { page: 1, limit: 100, search: search || undefined }),
    api.listItems({ page: 1, limit: 100, search: search || undefined, type: "SERVICE", isActive: true }),
  ]);
  return [
    ...stockResponse.data.map(mapStockToProduct),
    ...serviceResponse.data.map(mapServiceToProduct),
  ].sort((a, b) => a.name.localeCompare(b.name));
};

export function PosScreen() {
  const session = api.getSession();
  const sessionKey = session?.accessToken ?? "";
  const [query, setQuery] = useState("");
  const [stockRefreshKey, setStockRefreshKey] = useState(0);
  const [outlets, setOutlets] = useState<OutletRecord[]>([]);
  const [selectedOutletId, setSelectedOutletId] = useState("");
  const [products, setProducts] = useState<Product[]>([]);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [cartOpen, setCartOpen] = useState(false); // mobile cart panel toggle
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [paymentValues, setPaymentValues] = useState({ cash: "", card: "", mobile: "" });
  const [credit, setCredit] = useState(false);
  const [creditDueDate, setCreditDueDate] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState(true);
  const [productsLoading, setProductsLoading] = useState(true);
  const [screenError, setScreenError] = useState<string | null>(null);
  // Tier picker
  const [tierPickerProduct, setTierPickerProduct] = useState<Product | null>(null);
  const [tierPickerTiers, setTierPickerTiers]   = useState<PriceTierRecord[]>([]);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [discountApprovalOpen, setDiscountApprovalOpen] = useState(false);
  const [discountApprovalCode, setDiscountApprovalCode] = useState("");
  const [discountApprovalToken, setDiscountApprovalToken] = useState("");
  const [discountApprovalError, setDiscountApprovalError] = useState("");
  const [receipt, setReceipt] = useState<SaleReceipt | null>(null);
  const [cameraScannerOpen, setCameraScannerOpen] = useState(false);
  const [barcodeConfirmProduct, setBarcodeConfirmProduct] = useState<Product | null>(null);
  const [barcodeUpdateProduct, setBarcodeUpdateProduct] = useState<Product | null>(null);
  const [barcodeUpdateValue, setBarcodeUpdateValue] = useState("");
  const [barcodeUpdateError, setBarcodeUpdateError] = useState<string | null>(null);
  const [barcodeUpdateSaving, setBarcodeUpdateSaving] = useState(false);
  const [exchangeSession, setExchangeSession] = useState<{
    saleId: string;
    receiptNo: string;
    outletId: string;
    reason: string;
    note?: string;
    returnedItems: Array<{ saleItemId: string; itemId: string; name: string; sku: string; quantity: number; unitPrice: number; discount: number }>;
  } | null>(null);
  const [barcodeUpdateCameraOpen, setBarcodeUpdateCameraOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const handleBarcodeScan = useCallback((code: string) => {
    setQuery(code);
  }, []);

  useBarcodeScanner({
    enabled: !!session && !!selectedOutletId,
    targetRef: searchInputRef,
    onScan: handleBarcodeScan,
  });

  useRealtimeRefresh(() => setStockRefreshKey((current) => current + 1));

  useEffect(() => {
    const stored = sessionStorage.getItem("pos-exchange-session");
    if (!stored) return;
    try {
      const parsed = JSON.parse(stored);
      setExchangeSession(parsed);
      setSelectedOutletId(parsed.outletId);
      setCustomerName("");
      setCustomerPhone("");
      setNote(parsed.note ? `Exchange for ${parsed.receiptNo}: ${parsed.note}` : `Exchange for ${parsed.receiptNo}`);
      setCartOpen(true);
    } catch {
      sessionStorage.removeItem("pos-exchange-session");
    }
  }, []);

  useEffect(() => {
    const loadOutlets = async () => {
      if (!sessionKey) {
        setLoading(false);
        return;
      }

      try {
        const data = await api.listOutlets();
        const activeOutlets = data.filter((outlet) => outlet.isActive !== false);
        setOutlets(activeOutlets);

        const preferredOutletId = session?.user.defaultOutletId;
        const hasPreferredOutlet = !!preferredOutletId && activeOutlets.some((outlet) => outlet.id === preferredOutletId);
        setSelectedOutletId(hasPreferredOutlet ? preferredOutletId! : (activeOutlets[0]?.id ?? ""));
      } catch (err) {
        setScreenError(err instanceof Error ? err.message : "Failed to load outlets");
      } finally {
        setLoading(false);
      }
    };

    void loadOutlets();
  }, [sessionKey]);

  useEffect(() => {
    let active = true;
    const loadStock = async () => {
      if (!selectedOutletId || !sessionKey) {
        setProducts([]);
        setProductsLoading(false);
        return;
      }

      setProductsLoading(true);
      setProducts([]);
      setScreenError(null);
      try {
        const loadedProducts = await loadPosProducts(selectedOutletId, query);
        if (active) setProducts(loadedProducts);
      } catch (err) {
        if (active) setScreenError(err instanceof Error ? err.message : "Failed to load items");
      } finally {
        if (active) setProductsLoading(false);
      }
    };

    void loadStock();
    return () => { active = false; };
  }, [query, selectedOutletId, sessionKey, stockRefreshKey]);

  const filteredProducts = useMemo(() => {
    return products;
  }, [products]);

  const subtotal = useMemo(
    () => cart.reduce((sum, line) => sum + line.price * line.quantity, 0),
    [cart],
  );
  const totalDiscount = useMemo(
    () => cart.reduce((sum, line) => sum + line.discount, 0),
    [cart],
  );
  const total = subtotal - totalDiscount;
  const itemsCount = cart.reduce((sum, line) => sum + line.quantity, 0);
  const hasStockError = cart.some((line) => line.type !== "SERVICE" && line.quantity > line.stock);

  const addToCart = (product: Product, tierId?: string, tierLabel?: string, tierPrice?: number) => {
    setCart((current) => {
      const lineKey = getCartLineKey({ id: product.id, tierId });
      const existing = current.find((line) => getCartLineKey(line) === lineKey);
      if (existing) {
        return current.map((line) =>
          getCartLineKey(line) === lineKey
            ? { ...line, quantity: line.quantity + 1 }
            : line,
        );
      }
      const effectivePrice = tierPrice !== undefined ? tierPrice : product.price;
      return [...current, { ...product, price: effectivePrice, quantity: 1, discount: 0, tierId, tierLabel }];
    });
  };

  const handleAddProduct = async (product: Product) => {
    if (product.type === "SERVICE") {
      addToCart(product);
      return;
    }

    try {
      const tiers = await api.listPriceTiers(product.itemId);
      const activeTiersWithStock = tiers.filter((t) => t.isActive && t.quantity > 0);
      if (activeTiersWithStock.length === 0) {
        addToCart(product);
      } else {
        setTierPickerProduct(product);
        setTierPickerTiers(activeTiersWithStock);
      }
    } catch (err) {
      setScreenError(err instanceof Error
        ? `Could not load this item's price tiers: ${err.message}`
        : "Could not load this item's price tiers. Please try again before adding it to the sale.");
    }
  };

  const handleProductClick = (product: Product) => {
    setCartOpen(true);
    if (!product.barcode?.trim()) {
      setBarcodeConfirmProduct(product);
      return;
    }
    void handleAddProduct(product);
  };

  const openBarcodeUpdate = (product: Product) => {
    setBarcodeConfirmProduct(null);
    setBarcodeUpdateProduct(product);
    setBarcodeUpdateValue("");
    setBarcodeUpdateError(null);
  };

  const saveItemBarcode = async (barcode: string) => {
    if (!barcodeUpdateProduct) return;
    const normalizedBarcode = barcode.trim();
    if (!normalizedBarcode) {
      setBarcodeUpdateError("Enter a barcode or use 0000.");
      return;
    }

    setBarcodeUpdateSaving(true);
    setBarcodeUpdateError(null);
    try {
      const updated = await api.updateItem(barcodeUpdateProduct.itemId, { barcode: normalizedBarcode });
      const updatedProduct = {
        ...barcodeUpdateProduct,
        barcode: updated.barcode ?? normalizedBarcode,
      };
      setProducts((current) => current.map((product) =>
        product.itemId === barcodeUpdateProduct.itemId ? updatedProduct : product,
      ));
      setBarcodeUpdateProduct(null);
      setBarcodeUpdateValue("");
      await handleAddProduct(updatedProduct);
    } catch (err) {
      setBarcodeUpdateError(err instanceof Error ? err.message : "Failed to update barcode");
    } finally {
      setBarcodeUpdateSaving(false);
    }
  };

  const setLineDiscount = (lineKey: string, value: string) => {
    setDiscountApprovalToken("");
    setCart((current) =>
      current.map((line) => {
        if (getCartLineKey(line) !== lineKey) return line;
        const parsed = parseFloat(value);
        const discount = isNaN(parsed) || parsed < 0 ? 0 : parsed;
        return { ...line, discount };
      }),
    );
  };

  const updateQuantity = (lineKey: string, delta: number) => {
    setCart((current) =>
      current
        .map((line) =>
          getCartLineKey(line) === lineKey ? { ...line, quantity: line.quantity + delta } : line,
        )
        .filter((line) => line.quantity > 0),
    );
  };

  const removeFromCart = (lineKey: string) => {
    setCart((current) => current.filter((line) => getCartLineKey(line) !== lineKey));
  };

  const returnedValue = useMemo(
    () => exchangeSession?.returnedItems.reduce((sum, item) => {
      const netUnitPrice = Math.max(0, item.unitPrice - item.discount);
      return sum + netUnitPrice * item.quantity;
    }, 0) ?? 0,
    [exchangeSession],
  );

  const exchangeAdjustment = total - returnedValue;

  const clearCart = () => {
    setCart([]);
    setPaymentValues({ cash: "", card: "", mobile: "" });
    setCredit(false);
    setCreditDueDate("");
    setCustomerName("");
    setCustomerPhone("");
    setNote("");
    setCheckoutError(null);
    setPaymentOpen(false);
    setCartOpen(false);
    setDiscountApprovalToken("");
    if (exchangeSession) {
      sessionStorage.removeItem("pos-exchange-session");
      setExchangeSession(null);
    }
  };

  const openPayment = () => {
    if (cart.length === 0 || hasStockError) return;
    if (exchangeSession && cart.length === 0) {
      setCheckoutError("Select at least one replacement item.");
      return;
    }
    setPaymentOpen(true);
  };

  const refreshStock = async () => {
    if (!selectedOutletId) return;
    setProductsLoading(true);
    try {
      setProducts(await loadPosProducts(selectedOutletId, query));
    } finally {
      setProductsLoading(false);
    }
  };

  const resolveCustomerId = async () => {
    if (!customerName.trim() || !customerPhone.trim()) return undefined;

    const customers = await api.listCustomers({ search: customerPhone.trim(), page: 1, limit: 20 });
    const existing = customers.data.find((customer) => customer.phone === customerPhone.trim());
    if (existing) return existing.id;

    const created = await api.createCustomer({
      name: customerName.trim(),
      phone: customerPhone.trim(),
    });
    return created.id;
  };

  const requiresDiscountApproval = cart.some((line) =>
    line.discount > line.discountPrice * line.quantity,
  );

  const approveDiscountOverride = async () => {
    if (!/^\d{6}$/.test(discountApprovalCode)) {
      setDiscountApprovalError("Enter the 6-digit authenticator code.");
      return;
    }
    try {
      setDiscountApprovalError("");
      const result = await api.approveDiscount(discountApprovalCode);
      setDiscountApprovalToken(result.approvalToken);
      setDiscountApprovalCode("");
      setDiscountApprovalOpen(false);
    } catch (err) {
      setDiscountApprovalError(err instanceof Error ? err.message : "Approval failed");
    }
  };

  const confirmPayment = async () => {
    if (!selectedOutletId) return;
    if (exchangeSession && credit) {
      setCheckoutError("Credit payment is not available for exchanges.");
      return;
    }
    if (credit && (!customerName.trim() || !customerPhone.trim() || !creditDueDate)) {
      setCheckoutError("Customer name, phone, and settlement date are required for credit sales.");
      return;
    }
    if (requiresDiscountApproval && !discountApprovalToken) {
      setDiscountApprovalError("");
      setDiscountApprovalOpen(true);
      return;
    }

    setSubmitting(true);
    setCheckoutError(null);

    try {
      const customerId = await resolveCustomerId();
      const exchangeCharge = exchangeSession ? Math.max(0, exchangeAdjustment) : 0;
      const exchangeRefund = exchangeSession ? Math.max(0, -exchangeAdjustment) : 0;
      const payments = [
        Number(paymentValues.cash) > 0
          ? { method: "CASH" as const, amount: Number(paymentValues.cash) }
          : null,
        Number(paymentValues.card) > 0
          ? { method: "CARD" as const, amount: Number(paymentValues.card), reference: "CARD" }
          : null,
        Number(paymentValues.mobile) > 0
          ? { method: "CARD" as const, amount: Number(paymentValues.mobile), reference: "MOBILE" }
          : null,
      ].filter((payment) => payment !== null);

      const finalPayments = exchangeSession
        ? exchangeCharge > 0.005
          ? payments
          : []
        : payments;

      const sale = await api.checkoutSale({
        outletId: selectedOutletId,
        customerId,
        note: note.trim() || undefined,
        discountAmt: 0,
        ...(credit ? { creditDueDate } : {}),
        ...(discountApprovalToken ? { discountApprovalToken } : {}),
        exchangeSession: exchangeSession ? {
          originalSaleId: exchangeSession.saleId,
          returnedItems: exchangeSession.returnedItems,
          refundAmount: returnedValue,
        } : undefined,
        items: cart.map((line) => ({
          itemId: line.itemId,
          quantity: line.quantity,
          unitPrice: line.price,
          discount: line.discount > 0 ? line.discount : undefined,
          tierId: line.tierId,
        })),
        payments: finalPayments,
      });

      setReceipt(sale);
      setSuccessMessage(exchangeSession
        ? exchangeRefund > 0.005
          ? `Exchange completed. Refund ${asMoney(exchangeRefund)}.`
          : exchangeCharge > 0.005
            ? `Exchange completed. Customer paid ${asMoney(exchangeCharge)}.`
            : "Exchange completed with no price difference."
        : "Sale completed successfully.");
      // Open cash drawer (fire-and-forget; failure is non-blocking)
      if (!credit || Number(paymentValues.cash) > 0) void api.openCashDrawer().catch(() => {/* drawer not configured or unavailable */});
      clearCart();
      try {
        await refreshStock();
      } catch {
        setScreenError("Sale completed, but stock could not be refreshed. Reload the page.");
      }
    } catch (err) {
      setCheckoutError(err instanceof Error ? err.message : "Checkout failed");
    } finally {
      setSubmitting(false);
    }
  };

  if (!session) {
    return (
      <div className="rounded-[28px] border border-line bg-white p-8">
        <h2 className="text-2xl font-bold">Point of Sale</h2>
        <p className="mt-3 text-sm text-muted">Sign in first to load outlet stock and process live sales.</p>
        <Link href="/login" className="btn-primary mt-5 inline-flex">
          Go to login
        </Link>
      </div>
    );
  }

  return (
    <>
      {/* ── Mobile cart backdrop ── */}
      {cartOpen && (
        <div
          className="fixed inset-0 z-20 bg-ink/40 xl:hidden"
          onClick={() => setCartOpen(false)}
        />
      )}

      <div className="relative grid gap-5 xl:grid-cols-[1.3fr_0.9fr] xl:h-[calc(100vh-6rem)] xl:items-stretch">
        {/* ── Products panel ── */}
        <section className="xl:flex xl:flex-col xl:min-h-0">
          <h1 className="mb-3 flex items-center gap-2 text-2xl font-bold xl:shrink-0"><ShoppingCart className="h-6 w-6 text-brand" aria-hidden="true" />Point of Sale</h1>
          {/* Sticky search bar */}
          <div className="rounded-[24px] border border-line bg-white p-4 xl:shrink-0">
            <div className="flex flex-col gap-3">
              <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
                <select
                  value={selectedOutletId}
                  onChange={(event) => setSelectedOutletId(event.target.value)}
                  className="rounded-2xl border border-line bg-surface px-4 py-3 text-sm outline-none"
                >
                  {outlets.map((outlet) => (
                    <option key={outlet.id} value={outlet.id}>
                      {outlet.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="relative">
                <input
                  ref={searchInputRef}
                  type="text"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search products by name, SKU, category, or scan barcode"
                  className="w-full rounded-2xl border border-line bg-surface py-3 pl-11 pr-12 text-sm outline-none ring-brand/30 transition focus:ring"
                />
                <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden="true" />
                <div className="absolute right-2 top-1/2 -translate-y-1/2">
                  <BarcodeIconButton onClick={() => setCameraScannerOpen(true)} label="Scan item barcode" />
                </div>
              </div>
            </div>
          </div>

          {loading ? <div className="mt-4 max-w-48 xl:shrink-0"><LoadingSkeleton variant="text" rows={1} /></div> : null}
          {screenError ? <p className="mt-4 text-sm font-medium text-rose-600 xl:shrink-0">{screenError}</p> : null}
          {successMessage ? <p className="mt-4 text-sm font-medium text-emerald-700 xl:shrink-0">{successMessage}</p> : null}

          {/* Scrollable product grid */}
          <div className="mt-5 xl:flex-1 xl:overflow-y-auto xl:pr-1">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
            {productsLoading ? (
              <LoadingSkeleton variant="cards" rows={4} className="col-span-full" />
            ) : filteredProducts.length === 0 ? (
              <p className="col-span-full py-8 text-center text-sm text-muted">No items found.</p>
            ) : filteredProducts.map((product) => (
              <button
                key={product.id}
                type="button"
                onClick={() => handleProductClick(product)}
                className="rounded-[24px] border border-line bg-white p-4 text-left transition hover:-translate-y-0.5 hover:border-brand hover:shadow-lg active:scale-95"
              >
                <div className="min-w-0">
                  <p className="font-mono text-xs uppercase tracking-[0.14em] text-muted">
                    Item Code: {product.sku}{product.barcode ? ` · Barcode: ${product.barcode}` : ""}
                  </p>
                  <h3 className="mt-2 min-h-10 text-base font-semibold leading-snug break-words">{product.name}</h3>
                  <span className="mt-2 inline-block rounded-full bg-surface px-2 py-1 text-xs font-semibold text-muted">
                    {product.category}
                  </span>
                </div>
                <div className="mt-4 flex items-end justify-between">
                  <div>
                    <p className="text-xs text-muted">Price</p>
                    <p className="text-xl font-bold">{asMoney(product.price)}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-xs text-muted">{product.type === "SERVICE" ? "Type" : "In stock"}</p>
                    <p className="inline-flex items-center gap-1 text-sm font-semibold text-brand">
                      {product.type === "SERVICE" ? <><Wrench className="h-3.5 w-3.5" aria-hidden="true" />Service</> : product.stock}
                    </p>
                  </div>
                </div>
              </button>
            ))}
          </div>
          </div>

          {/* bottom padding for mobile FAB */}
          <div className="h-20 xl:hidden" />
        </section>

        {/* ── Cart panel — slide-in on mobile, static on xl ── */}
        <aside
          className={`fixed bottom-0 left-0 right-0 z-30 max-h-[85vh] overflow-y-auto rounded-t-3xl border border-line bg-white p-5 shadow-2xl transition-transform duration-300 xl:static xl:max-h-none xl:overflow-hidden xl:translate-y-0 xl:rounded-[28px] xl:shadow-sm xl:flex xl:flex-col ${cartOpen ? "translate-y-0" : "translate-y-full"}`}
        >
          <div className="flex items-center justify-between">
            <div>
              <p className="flex items-center gap-1.5 font-mono text-xs uppercase tracking-[0.18em] text-muted"><ShoppingCart className="h-3.5 w-3.5" aria-hidden="true" />Cart</p>
              <h3 className="mt-1 text-xl font-bold">Current order</h3>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={clearCart}
                className="inline-flex items-center gap-1.5 rounded-xl border border-line px-3 py-2 text-sm font-medium text-muted transition hover:border-accent hover:text-accent"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                Clear
              </button>
              <button
                type="button"
                onClick={() => setCartOpen(false)}
                className="rounded-xl border border-line p-2 text-muted transition hover:text-ink xl:hidden"
                aria-label="Close cart"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="mt-5 space-y-3 xl:flex-1 xl:overflow-y-auto xl:pr-1">
            {exchangeSession && (
              <div className="rounded-2xl border border-brand/30 bg-brand/5 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-[0.12em] text-brand">Exchange session</p>
                    <p className="mt-1 font-mono text-xs text-muted">Original receipt: {exchangeSession.receiptNo}</p>
                  </div>
                  <button type="button" onClick={() => { sessionStorage.removeItem("pos-exchange-session"); setExchangeSession(null); setNote(""); }} className="text-xs font-semibold text-muted hover:text-ink">Cancel exchange</button>
                </div>
                <div className="mt-3 space-y-2">
                  {exchangeSession.returnedItems.map((item) => (
                    <div key={item.saleItemId} className="flex items-start justify-between rounded-xl border border-brand/20 bg-white px-3 py-2">
                      <div><p className="text-sm font-semibold">{item.name}</p><p className="mt-0.5 text-xs text-muted">{item.sku} · Returned qty {item.quantity}</p></div>
                      <p className="text-sm font-semibold text-brand">{asMoney(Math.max(0, item.unitPrice - item.discount) * item.quantity)}</p>
                    </div>
                  ))}
                </div>
                <div className="mt-3 flex items-center justify-between border-t border-brand/20 pt-3 text-sm">
                  <span className="font-medium text-muted">Returned item value</span>
                  <span className="font-bold text-ink">{asMoney(returnedValue)}</span>
                </div>
              </div>
            )}

            <div className="rounded-2xl border border-line bg-surface p-4">
              <div className="grid gap-3">
                <input
                  value={customerName}
                  onChange={(event) => setCustomerName(event.target.value)}
                  placeholder="Customer name (optional)"
                  className="w-full rounded-xl border border-line bg-white px-3 py-2.5 text-sm outline-none"
                />
                <input
                  value={customerPhone}
                  onChange={(event) => setCustomerPhone(event.target.value)}
                  placeholder="Customer phone (optional)"
                  className="w-full rounded-xl border border-line bg-white px-3 py-2.5 text-sm outline-none"
                />
                <textarea
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  placeholder="Sale note"
                  className="min-h-20 w-full rounded-xl border border-line bg-white px-3 py-2.5 text-sm outline-none"
                />
              </div>
            </div>

            {cart.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-line bg-surface p-6 text-center text-sm text-muted">
                Tap a product card to add items.
              </div>
            ) : (
              cart.map((line) => {
                const lineKey = getCartLineKey(line);
                return (
                <div key={lineKey} className={`rounded-2xl border p-4 ${line.type !== "SERVICE" && line.quantity > line.stock ? "border-rose-400 bg-rose-50" : "border-line bg-surface"}`}>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold">{line.name}</p>
                      <p className="mt-1 text-xs text-muted">{line.sku}{line.tierLabel ? ` · ${line.tierLabel}` : ""}</p>
                    </div>
                    <div className="text-right">
                      {line.discount > 0 && (
                        <p className="text-xs text-muted line-through">{asMoney(line.price * line.quantity)}</p>
                      )}
                      <p className="text-sm font-semibold">{asMoney(line.price * line.quantity - line.discount)}</p>
                    </div>
                  </div>
                  <div className="mt-4 flex items-center justify-between">
                    <div className="inline-flex items-center rounded-xl border border-line bg-white">
                      <button
                        type="button"
                        onClick={() => updateQuantity(lineKey, -1)}
                        className="px-3 py-2 text-sm font-bold text-muted transition hover:text-ink"
                      >
                        <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <span className="min-w-10 px-2 text-center text-sm font-semibold">{line.quantity}</span>
                      <button
                        type="button"
                        onClick={() => updateQuantity(lineKey, 1)}
                        disabled={line.type !== "SERVICE" && line.quantity >= line.stock}
                        className="px-3 py-2 text-sm font-bold text-muted transition hover:text-ink disabled:cursor-not-allowed disabled:opacity-30"
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <span className="mx-1 h-5 w-px bg-line" />
                      <button
                        type="button"
                        onClick={() => removeFromCart(lineKey)}
                        className="px-2.5 py-2 text-muted transition hover:text-rose-600"
                        aria-label="Remove item"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                    <p className="text-xs text-muted">{asMoney(line.price)} each</p>
                  </div>
                  {line.type !== "SERVICE" && line.quantity > line.stock && (
                    <p className="mt-2 text-xs font-medium text-rose-600">
                      Only {line.stock} in stock — reduce quantity
                    </p>
                  )}
                  {/* Per-item discount */}
                  <div className="mt-3 flex items-center gap-2">
                    <label className="text-xs font-medium text-muted">Discount</label>
                    <div className="flex items-center rounded-xl border border-line bg-white px-3 py-1.5">
                      <span className="mr-1 text-xs font-medium text-muted">Rs.</span>
                      <input
                        type="number"
                        min={0}
                        step={0.01}
                        placeholder="0.00"
                        value={line.discount > 0 ? line.discount : ""}
                        onChange={(e) => setLineDiscount(lineKey, e.target.value)}
                        className="w-20 bg-transparent text-xs font-semibold text-rose-600 outline-none placeholder:text-muted"
                      />
                    </div>
                    {line.discountPrice > 0 && (
                      <span className="text-xs text-muted">max {asMoney(line.discountPrice * line.quantity)}</span>
                    )}
                    {line.discountPrice === 0 && (
                      <span className="text-xs text-muted italic">standard limit 0</span>
                    )}
                    {line.discount > 0 && (
                      <button
                        type="button"
                        onClick={() => setLineDiscount(lineKey, "0")}
                        className="text-xs text-muted transition hover:text-rose-600"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
                );
              })
            )}
          </div>

          <div className="mt-6 rounded-2xl bg-ink p-5 text-white xl:shrink-0">
            <div className="flex items-center justify-between text-sm text-white/70">
              <span>Subtotal</span>
              <span>{asMoney(subtotal)}</span>
            </div>
            {totalDiscount > 0 && (
              <div className="mt-2 flex items-center justify-between text-sm text-rose-400">
                <span>Discount</span>
                <span>− {asMoney(totalDiscount)}</span>
              </div>
            )}
            {exchangeSession ? (
              <>
                <div className="mt-2 flex items-center justify-between text-sm text-white/70">
                  <span>Replacement total</span>
                  <span>{asMoney(total)}</span>
                </div>
                <div className="mt-2 flex items-center justify-between text-sm text-white/70">
                  <span>Returned value</span>
                  <span>− {asMoney(returnedValue)}</span>
                </div>
                <div className="mt-4 flex items-center justify-between text-xl font-bold">
                  <span>{exchangeAdjustment > 0.005 ? "Customer pays" : exchangeAdjustment < -0.005 ? "Customer refund" : "Exchange difference"}</span>
                  <span>{asMoney(Math.abs(exchangeAdjustment))}</span>
                </div>
              </>
            ) : (
              <div className="mt-4 flex items-center justify-between text-xl font-bold">
                <span>Total</span>
                <span>{asMoney(total)}</span>
              </div>
            )}
            <button
              type="button"
              onClick={openPayment}
              disabled={hasStockError}
              className="mt-5 w-full rounded-2xl bg-accent px-4 py-3 text-sm font-semibold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <span className="inline-flex items-center justify-center gap-2"><CreditCard className="h-4 w-4" aria-hidden="true" />Take payment</span>
            </button>
            {hasStockError ? (
              <p className="mt-3 text-xs text-rose-400">Some items exceed available stock. Adjust quantities to continue.</p>
            ) : (
              <p className="mt-3 text-xs text-white/70">Cash, card, and mobile payments.</p>
            )}
          </div>
        </aside>
      </div>

      {/* ── Mobile FAB: open cart ── */}
      <button
        type="button"
        onClick={() => setCartOpen(true)}
        className="fixed bottom-6 right-6 z-10 flex items-center gap-2 rounded-2xl bg-ink px-5 py-3 text-sm font-semibold text-white shadow-xl transition hover:bg-brand xl:hidden"
      >
        <ShoppingCart className="h-4 w-4" aria-hidden="true" />
        Cart
        {itemsCount > 0 && (
          <span className="rounded-full bg-accent px-2 py-0.5 text-xs font-bold">{itemsCount}</span>
        )}
      </button>

      <PaymentModal
        open={paymentOpen}
        total={exchangeSession ? Math.max(0, exchangeAdjustment) : total}
        values={paymentValues}
        credit={credit}
        dueDate={creditDueDate}
        onCreditChange={setCredit}
        onDueDateChange={setCreditDueDate}
        errorMessage={checkoutError}
        submitting={submitting}
        onClose={() => setPaymentOpen(false)}
        onChange={(field, value) => setPaymentValues((current) => ({ ...current, [field]: value }))}
        onConfirm={confirmPayment}
      />

      <ReceiptModal
        receipt={receipt}
        onClose={() => {
          setReceipt(null);
          setPaymentOpen(false);
        }}
      />

      <CameraBarcodeScannerModal
        open={cameraScannerOpen}
        onClose={() => setCameraScannerOpen(false)}
        onDetected={(code) => {
          setQuery(code);
          searchInputRef.current?.focus();
        }}
        title="Scan item barcode"
      />

      {barcodeConfirmProduct && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-2xl">
            <p className="font-mono text-xs uppercase tracking-[0.14em] text-muted">Missing barcode</p>
            <h2 className="mt-1 text-lg font-bold">Update barcode for this item?</h2>
            <p className="mt-2 text-sm text-muted">
              <span className="font-semibold text-ink">{barcodeConfirmProduct.name}</span>
              <span className="block mt-1">SKU: {barcodeConfirmProduct.sku}</span>
            </p>
            <div className="mt-5 flex gap-2">
              <button
                type="button"
                onClick={() => {
                  const product = barcodeConfirmProduct;
                  setBarcodeConfirmProduct(null);
                  void handleAddProduct(product);
                }}
                className="flex-1 rounded-xl border border-line px-4 py-2.5 text-sm font-semibold"
              >
                No
              </button>
              <button type="button" onClick={() => openBarcodeUpdate(barcodeConfirmProduct)} className="btn-primary flex-1">Yes</button>
            </div>
          </div>
        </div>
      )}

      {barcodeUpdateProduct && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl">
            <p className="font-mono text-xs uppercase tracking-[0.14em] text-muted">Item details</p>
            <h2 className="mt-1 text-lg font-bold">Update barcode</h2>
            <div className="mt-3 grid grid-cols-2 gap-2 rounded-2xl border border-line bg-surface p-3 text-sm">
              <div><span className="block text-xs text-muted">Item</span><span className="font-semibold">{barcodeUpdateProduct.name}</span></div>
              <div><span className="block text-xs text-muted">SKU</span><span className="font-mono font-semibold">{barcodeUpdateProduct.sku}</span></div>
              <div><span className="block text-xs text-muted">Category</span><span>{barcodeUpdateProduct.category}</span></div>
              <div><span className="block text-xs text-muted">Price</span><span className="font-semibold">{asMoney(barcodeUpdateProduct.price)}</span></div>
            </div>

            <label className="mt-4 block text-xs font-medium text-muted">Barcode</label>
            <div className="relative mt-1">
              <input
                value={barcodeUpdateValue}
                onChange={(event) => setBarcodeUpdateValue(event.target.value)}
                placeholder="Scan or enter barcode"
                autoFocus
                className="w-full rounded-xl border border-line bg-surface py-3 pl-3 pr-12 text-sm outline-none"
              />
              <div className="absolute right-2 top-1/2 -translate-y-1/2">
                <BarcodeIconButton onClick={() => setBarcodeUpdateCameraOpen(true)} label="Scan item barcode" />
              </div>
            </div>
            {barcodeUpdateError && <p className="mt-2 text-xs font-medium text-rose-600">{barcodeUpdateError}</p>}

            <div className="mt-5 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setBarcodeUpdateProduct(null)}
                disabled={barcodeUpdateSaving}
                className="rounded-xl border border-line px-4 py-2.5 text-sm font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void saveItemBarcode("0000")}
                disabled={barcodeUpdateSaving}
                className="rounded-xl border border-line px-4 py-2.5 text-sm font-semibold text-brand"
              >
                Use 0000
              </button>
            </div>
            <button
              type="button"
              onClick={() => void saveItemBarcode(barcodeUpdateValue)}
              disabled={barcodeUpdateSaving || !barcodeUpdateValue.trim()}
              className="btn-primary mt-2 w-full disabled:opacity-50"
            >
              {barcodeUpdateSaving ? "Saving..." : "Save barcode"}
            </button>
          </div>
        </div>
      )}

      <CameraBarcodeScannerModal
        open={barcodeUpdateCameraOpen}
        onClose={() => setBarcodeUpdateCameraOpen(false)}
        onDetected={(code) => {
          setBarcodeUpdateValue(code);
          setBarcodeUpdateCameraOpen(false);
        }}
        title="Scan item barcode"
      />

      {discountApprovalOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-2xl">
            <p className="font-mono text-xs uppercase tracking-[0.14em] text-muted">Manager approval</p>
            <h2 className="mt-1 text-lg font-bold">Discount exceeds approved limit</h2>
            <p className="mt-2 text-sm text-muted">Enter the 6-digit Google Authenticator code from the approving manager.</p>
            <input
              value={discountApprovalCode}
              onChange={(event) => setDiscountApprovalCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
              inputMode="numeric"
              autoFocus
              placeholder="000000"
              className="mt-4 w-full rounded-xl border border-line bg-surface px-3 py-3 text-center font-mono text-xl outline-none"
            />
            {discountApprovalError && <p className="mt-2 text-xs font-medium text-rose-600">{discountApprovalError}</p>}
            <div className="mt-5 flex gap-2">
              <button type="button" onClick={() => setDiscountApprovalOpen(false)} className="flex-1 rounded-xl border border-line px-4 py-2.5 text-sm font-semibold">Cancel</button>
              <button type="button" onClick={approveDiscountOverride} disabled={!/^\d{6}$/.test(discountApprovalCode)} className="btn-primary flex-1 disabled:opacity-50">Approve</button>
            </div>
          </div>
        </div>
      )}

      {/* Tier picker modal */}
      {tierPickerProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setTierPickerProduct(null)}>
          <div className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <h2 className="text-lg font-bold">Select Price</h2>
            <p className="mt-1 text-sm text-muted">{tierPickerProduct.name}</p>
            <div className="mt-4 space-y-2">
              {tierPickerTiers.map((tier) => (
                <button
                  key={tier.id}
                  type="button"
                  onClick={() => {
                    addToCart(tierPickerProduct, tier.id, tier.label, Number(tier.sellingPrice));
                    setTierPickerProduct(null);
                    setTierPickerTiers([]);
                  }}
                  className="flex w-full items-center justify-between rounded-2xl border border-line bg-surface px-4 py-3 text-left transition hover:border-brand hover:bg-brand/5"
                >
                  <div>
                    <p className="font-medium">{tier.label}</p>
                    <p className="text-xs text-muted">{tier.quantity} in stock</p>
                  </div>
                  <span className="font-mono text-sm font-semibold text-brand">Rs.{Number(tier.sellingPrice).toFixed(2)}</span>
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  addToCart(tierPickerProduct);
                  setTierPickerProduct(null);
                  setTierPickerTiers([]);
                }}
                className="w-full rounded-2xl border border-line px-4 py-3 text-sm text-muted transition hover:bg-surface"
              >
                Use default price (Rs.{tierPickerProduct.price.toFixed(2)})
              </button>
            </div>
            <button type="button" onClick={() => setTierPickerProduct(null)} className="mt-4 w-full text-sm text-muted hover:text-ink">Cancel</button>
          </div>
        </div>
      )}
    </>
  );
}
