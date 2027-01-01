"use client";

import { LoadingSpinner } from "@/components/shared/loading-spinner";
import { LoadingSkeleton } from "@/components/shared/loading-skeleton";
import { useEffect, useRef, useState } from "react";
import { ArrowLeftRight, History, MapPin, Package, Plus, X } from "lucide-react";
import {
  api,
  type ItemRecord,
  type OutletRecord,
  type PriceTierRecord,
  type TransferRecord,
  type WarehouseRecord,
} from "@/lib/api";
import { CameraBarcodeScannerModal } from "@/components/pos/camera-barcode-scanner-modal";
import { BarcodeIconButton } from "@/components/shared/barcode-icon-button";
import { useBarcodeScanner } from "@/lib/use-barcode-scanner";
import { useRealtimeRefresh } from "@/lib/use-realtime-refresh";
import { loadAllPages } from "@/lib/load-all-pages";

type LocationType = "WAREHOUSE" | "OUTLET";

type BasketLine = {
  itemId: string;
  sku: string;
  name: string;
  quantity: number;
};

type ReceiveDraftLine = {
  transferItemId: string;
  itemId: string;
  sku: string;
  name: string;
  requestedQty: number;
  receivedQty: string;
};

type ReceiveDraft = {
  transfer: TransferRecord;
  items: ReceiveDraftLine[];
};

type RecentRestockSummary = {
  warehouseId: string;
  items: Array<{ itemId: string; quantity: number }>;
};

const parseRecentRestockSummary = (raw: string): RecentRestockSummary => {
  const value: unknown = JSON.parse(raw);
  if (typeof value !== "object" || value === null) throw new Error("Invalid restock summary.");
  const record = value as Record<string, unknown>;
  if (typeof record.warehouseId !== "string" || !Array.isArray(record.items)) {
    throw new Error("Invalid restock summary.");
  }
  const items = record.items.map((entry): RecentRestockSummary["items"][number] => {
    if (typeof entry !== "object" || entry === null) throw new Error("Invalid restock summary item.");
    const line = entry as Record<string, unknown>;
    if (typeof line.itemId !== "string" || !Number.isInteger(line.quantity) || Number(line.quantity) <= 0) {
      throw new Error("Invalid restock summary item.");
    }
    return { itemId: line.itemId, quantity: Number(line.quantity) };
  });
  return { warehouseId: record.warehouseId, items };
};

const STATUS_STYLES: Record<TransferRecord["status"], string> = {
  PENDING: "bg-amber-100 text-amber-700",
  DISPATCHED: "bg-sky-100 text-sky-700",
  RECEIVED: "bg-emerald-100 text-emerald-700",
  CANCELLED: "bg-rose-100 text-rose-700",
};

const getLocationName = (
  type: LocationType,
  id: string,
  outlets: OutletRecord[],
  warehouses: WarehouseRecord[],
) => {
  if (type === "OUTLET") return outlets.find((o) => o.id === id)?.name ?? id;
  return warehouses.find((w) => w.id === id)?.name ?? id;
};

const getTransferLineCount = (transfer: TransferRecord) =>
  transfer._count?.items ?? transfer.items?.length ?? 0;

export function TransferScreen() {
  const session = api.getSession();
  const canCreateTransfer = session?.user?.permissions?.includes("transfers:create") ?? false;

  // ── Catalogue data ──────────────────────────────────────────────────────
  const [warehouses, setWarehouses] = useState<WarehouseRecord[]>([]);
  const [outlets, setOutlets] = useState<OutletRecord[]>([]);
  const [items, setItems] = useState<ItemRecord[]>([]);
  const [transfers, setTransfers] = useState<TransferRecord[]>([]);
  const [sourceStock, setSourceStock] = useState<Map<string, number>>(new Map());
  const [sourceStockLoading, setSourceStockLoading] = useState(false);
  const [sourceStockRefreshKey, setSourceStockRefreshKey] = useState(0);

  // ── Transfer builder ────────────────────────────────────────────────────
  const [fromType, setFromType] = useState<LocationType>("WAREHOUSE");
  const [fromId, setFromId] = useState("");
  const [toType, setToType] = useState<LocationType>("OUTLET");
  const [toId, setToId] = useState("");
  const [note, setNote] = useState("");

  // ── Item picker ──────────────────────────────────────────────────────────
  const [selectedPickerItem, setSelectedPickerItem] = useState<ItemRecord | null>(null);
  const [pickerQty, setPickerQty] = useState("1");
  const [itemSearch, setItemSearch] = useState("");
  const [itemPage, setItemPage] = useState(1);
  const [itemTotalPages, setItemTotalPages] = useState(0);
  const [itemLoading, setItemLoading] = useState(false);
  const [itemLoadFailed, setItemLoadFailed] = useState(false);
  const [itemRefreshKey, setItemRefreshKey] = useState(0);
  const [itemDropdownOpen, setItemDropdownOpen] = useState(false);
  const itemComboRef = useRef<HTMLDivElement>(null);
  const itemSearchRef = useRef<HTMLInputElement>(null);
  const [cameraScannerOpen, setCameraScannerOpen] = useState(false);

  useBarcodeScanner({
    enabled: !!session,
    targetRef: itemSearchRef,
    onScan: (code) => {
      setItemSearch(code);
      setItemPage(1);
      setItemDropdownOpen(true);
    },
  });

  // ── Basket (multi-item) ──────────────────────────────────────────────────
  const [basket, setBasket] = useState<BasketLine[]>([]);

  // ── UI state ─────────────────────────────────────────────────────────────
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"create" | "history">("history");
  const [recentRestock, setRecentRestock] = useState<RecentRestockSummary | null>(null);
  const [recentRestockStock, setRecentRestockStock] = useState<Map<string, number>>(new Map());
  const [recentRestockItems, setRecentRestockItems] = useState<Map<string, ItemRecord>>(new Map());
  const [recentRestockTiers, setRecentRestockTiers] = useState<Map<string, PriceTierRecord[]>>(new Map());
  const [recentRestockLoading, setRecentRestockLoading] = useState(false);
  const [receiveDraft, setReceiveDraft] = useState<ReceiveDraft | null>(null);
  const [receiveError, setReceiveError] = useState<string | null>(null);
  const [detailTransfer, setDetailTransfer] = useState<TransferRecord | null>(null);

  const sessionKey = session?.accessToken ?? "";

  useRealtimeRefresh(() => {
    setSourceStockRefreshKey((current) => current + 1);
    void api.listTransfers({ page: 1, limit: 100 })
      .then(({ data }) => {
        setTransfers(data);
        setDetailTransfer((current) => current ? data.find((transfer) => transfer.id === current.id) ?? current : null);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to refresh transfers"));
    setItemRefreshKey((current) => current + 1);
  });

  // ── Bootstrap ────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!sessionKey) {
      setLoading(false);
      return;
    }
    const load = async () => {
      try {
        const [warehouseData, outletData, { data: transferData }] = await Promise.all([
          api.listWarehouses(),
          api.listOutlets(),
          api.listTransfers({ page: 1, limit: 100 }),
        ]);
        setWarehouses(warehouseData);
        setOutlets(outletData);
        setTransfers(transferData);

        const initialFromType: LocationType = warehouseData.length > 0 ? "WAREHOUSE" : "OUTLET";
        const initialFromId = initialFromType === "WAREHOUSE"
          ? warehouseData[0]?.id ?? ""
          : outletData[0]?.id ?? "";
        const otherType: LocationType = initialFromType === "WAREHOUSE" ? "OUTLET" : "WAREHOUSE";
        const otherLocations = otherType === "WAREHOUSE" ? warehouseData : outletData;
        const sameTypeLocations = initialFromType === "WAREHOUSE" ? warehouseData : outletData;
        const initialToType = otherLocations.length > 0 ? otherType : initialFromType;
        const initialToId = otherLocations.length > 0
          ? otherLocations[0].id
          : sameTypeLocations.find((location) => location.id !== initialFromId)?.id ?? "";
        setFromType(initialFromType);
        setFromId(initialFromId);
        setToType(initialToType);
        setToId(initialToId);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load transfer data");
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, [sessionKey]);

  useEffect(() => {
    if (!sessionKey) return;
    let active = true;
    setItemLoading(true);
    setItemLoadFailed(false);
    const timer = setTimeout(() => {
      void api.listItems({
        page: itemPage,
        limit: 100,
        search: itemSearch.trim() || undefined,
        isActive: true,
        excludeServices: true,
      }).then(({ data, meta }) => {
        if (!active) return;
        if (!meta) throw new Error("Missing item pagination metadata.");
        if (itemPage > Math.max(1, meta.totalPages)) {
          setItemPage(Math.max(1, meta.totalPages));
          return;
        }
        setItems(data);
        setItemTotalPages(meta.totalPages);
        setSelectedPickerItem((current) => current ?? data[0] ?? null);
      }).catch((err) => {
        if (active) {
          setItems([]);
          setItemTotalPages(0);
          setItemLoadFailed(true);
          setError(err instanceof Error ? err.message : "Failed to load items");
        }
      }).finally(() => {
        if (active) setItemLoading(false);
      });
    }, 200);
    return () => { active = false; clearTimeout(timer); };
  }, [sessionKey, itemSearch, itemPage, itemRefreshKey]);

  useEffect(() => {
    const shouldOpenTransferCreator = sessionStorage.getItem("pos-open-transfer-create") === "true";
    if (shouldOpenTransferCreator) {
      sessionStorage.removeItem("pos-open-transfer-create");
      if (canCreateTransfer) {
        setActiveTab("create");
      } else {
        setError("You need transfer creation permission to create a transfer request.");
      }
    }

    const raw = sessionStorage.getItem("pos-recent-restock");
    if (!raw) return;
    try {
      setRecentRestock(parseRecentRestockSummary(raw));
    } catch (err) {
      sessionStorage.removeItem("pos-recent-restock");
      setError(err instanceof Error ? err.message : "Could not read the recent restock summary.");
    }
  }, [canCreateTransfer]);

  useEffect(() => {
    if (!recentRestock) return;
    let active = true;
    setRecentRestockLoading(true);
    const loadRecentRestockDetails = async () => {
      try {
        const [stockRows, tiersByItem] = await Promise.all([
          loadAllPages((page) => api.getWarehouseStock(recentRestock.warehouseId, { page, limit: 500 })),
          Promise.all(recentRestock.items.map(async ({ itemId }) => [
            itemId,
            await api.listPriceTiers(itemId, true),
          ] as const)),
        ]);
        if (!active) return;
        const quantityByItem = new Map<string, number>();
        const itemsById = new Map<string, ItemRecord>();
        for (const row of stockRows) {
          quantityByItem.set(row.item.id, row.quantity);
          itemsById.set(row.item.id, row.item);
        }
        setRecentRestockStock(quantityByItem);
        setRecentRestockItems(itemsById);
        setRecentRestockTiers(new Map(tiersByItem));
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : "Failed to load purchased stock details");
      } finally {
        if (active) setRecentRestockLoading(false);
      }
    };
    void loadRecentRestockDetails();
    return () => { active = false; };
  }, [recentRestock]);

  useEffect(() => {
    if (!recentRestock || !warehouses.some((warehouse) => warehouse.id === recentRestock.warehouseId)) return;
    setFromType("WAREHOUSE");
    setFromId(recentRestock.warehouseId);
    if (canCreateTransfer) setActiveTab("create");
  }, [recentRestock, warehouses, canCreateTransfer]);

  const alreadyInBasket = selectedPickerItem
    ? basket.find((line) => line.itemId === selectedPickerItem.id)?.quantity ?? 0
    : 0;
  const availableForSelectedItem = selectedPickerItem
    ? Math.max(0, (sourceStock.get(selectedPickerItem.id) ?? 0) - alreadyInBasket)
    : 0;
  const pickerQtyNum = Number(pickerQty);
  const pickerQtyExceedsStock =
    !!selectedPickerItem && !!fromId && !sourceStockLoading && pickerQtyNum > availableForSelectedItem;

  useEffect(() => {
    const handler = (event: MouseEvent) => {
      if (itemComboRef.current && !itemComboRef.current.contains(event.target as Node)) {
        setItemDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  useEffect(() => {
    if (!fromId) {
      setSourceStock(new Map());
      setSourceStockLoading(false);
      return;
    }

    let active = true;
    setSourceStock(new Map());
    setSourceStockLoading(true);
    const loadSourceStock = async () => {
      try {
        const rows = await loadAllPages((page) => fromType === "WAREHOUSE"
          ? api.getWarehouseStock(fromId, { page, limit: 500 })
          : api.getOutletStock(fromId, { page, limit: 500 }));
        const stock = new Map<string, number>();
        for (const row of rows) {
          stock.set(row.item.id, (stock.get(row.item.id) ?? 0) + row.quantity);
        }
        if (active) setSourceStock(stock);
      } catch (err) {
        if (active) {
          setSourceStock(new Map());
          setError(err instanceof Error ? err.message : "Failed to load source stock");
        }
      } finally {
        if (active) setSourceStockLoading(false);
      }
    };
    void loadSourceStock();
    return () => { active = false; };
  }, [fromType, fromId, sourceStockRefreshKey]);

  const addToBasket = () => {
    const quantity = Number(pickerQty);
    if (!selectedPickerItem || sourceStockLoading || !Number.isInteger(quantity) || quantity <= 0) return;
    if (pickerQtyExceedsStock) {
      setError(
        availableForSelectedItem === 0
          ? "No stock available at source for this item."
          : `Only ${availableForSelectedItem} unit${availableForSelectedItem !== 1 ? "s" : ""} available at source.`,
      );
      return;
    }

    setError(null);
    setBasket((current) => {
      const existing = current.find((line) => line.itemId === selectedPickerItem.id);
      if (existing) {
        return current.map((line) =>
          line.itemId === selectedPickerItem.id ? { ...line, quantity: line.quantity + quantity } : line,
        );
      }
      return [...current, {
        itemId: selectedPickerItem.id,
        sku: selectedPickerItem.sku,
        name: selectedPickerItem.name,
        quantity,
      }];
    });
    setPickerQty("1");
  };

  const removeFromBasket = (itemId: string) => {
    setBasket((current) => current.filter((line) => line.itemId !== itemId));
  };

  const updateBasketQty = (itemId: string, quantity: number) => {
    const wholeQuantity = Math.floor(quantity);
    if (wholeQuantity <= 0) {
      removeFromBasket(itemId);
      return;
    }
    const available = sourceStock.get(itemId);
    const safeQuantity = available === undefined ? wholeQuantity : Math.min(wholeQuantity, available);
    setBasket((current) => current.map((line) =>
      line.itemId === itemId ? { ...line, quantity: safeQuantity } : line,
    ));
  };

  const submitTransfer = async () => {
    if (!canCreateTransfer) {
      setError("You need transfer creation permission to create a transfer request.");
      return;
    }
    if (basket.length === 0) {
      setError("Add at least one item to the basket.");
      return;
    }
    if (!fromId || !toId) {
      setError("Select source and destination locations.");
      return;
    }
    if (fromType === toType && fromId === toId) {
      setError("Source and destination must be different.");
      return;
    }
    if (sourceStockLoading) {
      setError("Wait for source stock to finish loading before creating the request.");
      return;
    }
    const unavailableLine = basket.find((line) => line.quantity > (sourceStock.get(line.itemId) ?? 0));
    if (unavailableLine) {
      setError(`There is not enough stock at the source for ${unavailableLine.name}.`);
      return;
    }

    setError(null);
    setMessage(null);
    setSubmitting(true);
    try {
      await api.createTransfer({
        fromType,
        fromId,
        toType,
        toId,
        items: basket.map((line) => ({ itemId: line.itemId, quantity: line.quantity })),
        note: note.trim() || undefined,
      });
      setBasket([]);
      setNote("");
      const { data } = await api.listTransfers({ page: 1, limit: 100 });
      setTransfers(data);
      setMessage(`Transfer created with ${basket.length} line${basket.length !== 1 ? "s" : ""}.`);
      setActiveTab("history");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create transfer");
    } finally {
      setSubmitting(false);
    }
  };

  // ── Dispatch a transfer ──────────────────────────────────────────────────
  const dispatch = async (transfer: TransferRecord) => {
    setActionLoading(transfer.id);
    setError(null);
    setMessage(null);
    try {
      await api.dispatchTransfer(transfer.id);
      const { data } = await api.listTransfers({ page: 1, limit: 100 });
      setTransfers(data);
      setMessage(`Transfer ${transfer.transferNo} dispatched.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to dispatch transfer");
    } finally {
      setActionLoading(null);
    }
  };

  // ── Prepare receipt confirmation ────────────────────────────────────────
  const openReceiveConfirmation = async (transfer: TransferRecord) => {
    setActionLoading(transfer.id);
    setError(null);
    setMessage(null);
    setReceiveError(null);
    try {
      // listTransfers uses summary include (no items). Fetch the full detail first.
      const full = await api.getTransferById(transfer.id);
      if (!full.items || full.items.length === 0) {
        setError("Transfer has no items to receive.");
        return;
      }
      setReceiveDraft({
        transfer: full,
        items: full.items.map((item) => ({
          transferItemId: item.id,
          itemId: item.itemId,
          sku: item.item?.sku ?? item.itemId,
          name: item.item?.name ?? item.itemId,
          requestedQty: item.quantity,
          receivedQty: String(item.quantity),
        })),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load transfer details");
    } finally {
      setActionLoading(null);
    }
  };

  const updateReceivedQty = (transferItemId: string, value: string) => {
    setReceiveDraft((draft) => draft && ({
      ...draft,
      items: draft.items.map((item) =>
        item.transferItemId === transferItemId ? { ...item, receivedQty: value } : item,
      ),
    }));
  };

  const confirmReceipt = async () => {
    if (!receiveDraft) return;

    const invalidItem = receiveDraft.items.find((item) => {
      const quantity = Number(item.receivedQty);
      return item.receivedQty.trim() === "" || !Number.isInteger(quantity) || quantity < 0 || quantity > item.requestedQty;
    });
    if (invalidItem) {
      setReceiveError(`Enter a whole quantity from 0 to ${invalidItem.requestedQty} for ${invalidItem.name}.`);
      return;
    }

    const transfer = receiveDraft.transfer;
    setActionLoading(transfer.id);
    setReceiveError(null);
    try {
      await api.receiveTransfer(transfer.id, {
        items: receiveDraft.items.map((item) => ({
          transferItemId: item.transferItemId,
          receivedQty: Number(item.receivedQty),
        })),
      });
      const { data } = await api.listTransfers({ page: 1, limit: 100 });
      setTransfers(data);
      setMessage(`Transfer ${transfer.transferNo} received.`);
      setReceiveDraft(null);
    } catch (err) {
      setReceiveError(err instanceof Error ? err.message : "Failed to receive transfer");
    } finally {
      setActionLoading(null);
    }
  };

  const viewTransferDetails = async (transfer: TransferRecord) => {
    setActionLoading(transfer.id);
    setError(null);
    try {
      setDetailTransfer(await api.getTransferById(transfer.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load transfer details");
    } finally {
      setActionLoading(null);
    }
  };

  // ── Cancel a transfer ────────────────────────────────────────────────────
  const cancel = async (transfer: TransferRecord) => {
    setActionLoading(transfer.id);
    setError(null);
    setMessage(null);
    try {
      await api.cancelTransfer(transfer.id);
      const { data } = await api.listTransfers({ page: 1, limit: 100 });
      setTransfers(data);
      setMessage(`Transfer ${transfer.transferNo} cancelled.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to cancel transfer");
    } finally {
      setActionLoading(null);
    }
  };

  // ── Pending transfers need action ────────────────────────────────────────
  const pendingTransfers = transfers.filter((t) => t.status === "PENDING");
  const dispatchedTransfers = transfers.filter((t) => t.status === "DISPATCHED");
  const recentDone = transfers
    .filter((t) => t.status === "RECEIVED" || t.status === "CANCELLED")
    .slice(0, 10);
  const recentRestockWarehouse = recentRestock
    ? warehouses.find((warehouse) => warehouse.id === recentRestock.warehouseId)
    : undefined;
  const fromOptions = fromType === "WAREHOUSE" ? warehouses : outlets;
  const toOptions = toType === "WAREHOUSE" ? warehouses : outlets;

  if (!session) {
    return (
      <div className="rounded-[28px] border border-line bg-white p-8">
        <h2 className="flex items-center gap-2 text-2xl font-bold"><ArrowLeftRight className="h-6 w-6 text-brand" aria-hidden="true" />Stock Transfers</h2>
        <p className="mt-3 text-sm text-muted">Sign in to manage stock transfers.</p>
      </div>
    );
  }

  return (
    <div className="space-y-5">

      {/* Page heading and transfer counts */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold">Stock transfers</h1>
          <p className="mt-1 text-sm text-muted">
            Create transfer requests, review them before dispatch, and track stock in transit.
          </p>
        </div>
        <div className="flex gap-3">
          <div className="rounded-[20px] border border-line bg-white px-4 py-3">
            <p className="text-xs text-muted">Pending</p>
            <p className="mt-0.5 text-2xl font-bold">{pendingTransfers.length}</p>
          </div>
          <div className="rounded-[20px] border border-line bg-white px-4 py-3">
            <p className="text-xs text-muted">In transit</p>
            <p className="mt-0.5 text-2xl font-bold">{dispatchedTransfers.length}</p>
          </div>
        </div>
      </div>

      <div className="flex w-fit gap-1 rounded-xl border border-line bg-surface p-1">
        {canCreateTransfer && (
          <button
            type="button"
            onClick={() => setActiveTab("create")}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition ${
              activeTab === "create" ? "bg-white text-ink shadow-sm" : "text-muted hover:text-ink"
            }`}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Create transfer
          </button>
        )}
        <button
          type="button"
          onClick={() => setActiveTab("history")}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition ${
            activeTab === "history" ? "bg-white text-ink shadow-sm" : "text-muted hover:text-ink"
          }`}
        >
          <History className="h-4 w-4" aria-hidden="true" />
          Transfers
        </button>
      </div>

      {loading && <div className="max-w-56"><LoadingSkeleton variant="text" rows={1} /></div>}
      {error && <p className="text-sm font-medium text-rose-600">{error}</p>}
      {message && <p className="text-sm font-medium text-emerald-700">{message}</p>}

      {recentRestock && (
        <section className="rounded-[24px] border border-emerald-200 bg-emerald-50/60 p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="font-mono text-xs uppercase tracking-[0.16em] text-emerald-800">Purchase received</p>
              <h2 className="mt-1 text-lg font-bold text-ink">
                New stock at {recentRestockWarehouse?.name ?? "selected warehouse"}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => {
                sessionStorage.removeItem("pos-recent-restock");
                setRecentRestock(null);
                setRecentRestockStock(new Map());
                setRecentRestockItems(new Map());
                setRecentRestockTiers(new Map());
              }}
              className="rounded-lg border border-emerald-200 bg-white px-3 py-1.5 text-xs font-semibold text-muted hover:text-ink"
            >
              Dismiss
            </button>
          </div>
          {recentRestockLoading ? (
            <div className="mt-4"><LoadingSkeleton variant="list" rows={2} /></div>
          ) : (
            <div className="mt-4 grid gap-3 lg:grid-cols-2">
              {recentRestock.items.map((line) => {
                const item = recentRestockItems.get(line.itemId);
                const availableTiers = (recentRestockTiers.get(line.itemId) ?? [])
                  .filter((tier) => tier.isActive && tier.quantity > 0);
                return (
                  <article key={line.itemId} className="rounded-2xl border border-emerald-100 bg-white p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <h3 className="font-semibold">{item?.name ?? "Purchased item"}</h3>
                        <p className="mt-0.5 font-mono text-xs text-muted">{item?.sku ?? line.itemId}</p>
                      </div>
                      <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-bold text-emerald-800">
                        +{line.quantity} purchased
                      </span>
                    </div>
                    <div className="mt-3 grid gap-1 text-xs text-muted sm:grid-cols-2">
                      <p>Current warehouse quantity: <strong className="text-ink">{recentRestockStock.get(line.itemId) ?? 0}</strong></p>
                      <p>Current cost price: <strong className="text-ink">Rs.{Number(item?.costPrice ?? 0).toFixed(2)}</strong></p>
                      <p>Default item price (shared): <strong className="text-ink">Rs.{Number(item?.sellingPrice ?? 0).toFixed(2)}</strong></p>
                    </div>
                    <div className="mt-3 border-t border-line pt-3">
                      <p className="text-xs font-semibold text-muted">Available price tiers</p>
                      {availableTiers.length === 0 ? (
                        <p className="mt-1 text-xs text-muted">No stocked active tiers.</p>
                      ) : (
                        <ul className="mt-1 space-y-1">
                          {availableTiers.map((tier) => (
                            <li key={tier.id} className="flex flex-wrap justify-between gap-x-3 text-xs">
                              <span>{tier.label} · {tier.quantity} available</span>
                              <span>Cost Rs.{Number(tier.costPrice).toFixed(2)} · Sell Rs.{Number(tier.sellingPrice).toFixed(2)}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {activeTab === "create" && canCreateTransfer && (
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_480px]">
          <section className="space-y-6 rounded-[28px] border border-line bg-white p-6">
            <div>
              <p className="font-mono text-xs uppercase tracking-[0.18em] text-muted">Transfer route</p>
              <h2 className="mt-1 flex items-center gap-2 text-xl font-bold">
                <MapPin className="h-5 w-5 text-brand" aria-hidden="true" />
                Set source and destination
              </h2>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="space-y-2 text-xs font-semibold uppercase tracking-wide text-muted">
                From
                <select
                  value={fromType}
                  onChange={(event) => {
                    setFromType(event.target.value as LocationType);
                    setFromId("");
                    setBasket([]);
                  }}
                  className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm font-normal normal-case text-ink outline-none"
                >
                  <option value="WAREHOUSE">Warehouse</option>
                  <option value="OUTLET">Outlet</option>
                </select>
                <select
                  aria-label="Source location"
                  value={fromId}
                  onChange={(event) => {
                    setFromId(event.target.value);
                    setBasket([]);
                  }}
                  className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm font-normal normal-case text-ink outline-none"
                >
                  <option value="">Select a location</option>
                  {fromOptions.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}
                </select>
              </label>

              <label className="space-y-2 text-xs font-semibold uppercase tracking-wide text-muted">
                To
                <select
                  value={toType}
                  onChange={(event) => {
                    setToType(event.target.value as LocationType);
                    setToId("");
                  }}
                  className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm font-normal normal-case text-ink outline-none"
                >
                  <option value="OUTLET">Outlet</option>
                  <option value="WAREHOUSE">Warehouse</option>
                </select>
                <select
                  aria-label="Destination location"
                  value={toId}
                  onChange={(event) => setToId(event.target.value)}
                  className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm font-normal normal-case text-ink outline-none"
                >
                  <option value="">Select a location</option>
                  {toOptions.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}
                </select>
              </label>
            </div>

            <div>
              <p className="font-mono text-xs uppercase tracking-[0.18em] text-muted">Add items</p>
              <h3 className="mt-1 flex items-center gap-2 text-lg font-bold">
                <Package className="h-5 w-5 text-brand" aria-hidden="true" />
                Pick items for this transfer
              </h3>
              <div className="mt-4 grid grid-cols-[minmax(0,1fr)_5.5rem_auto] items-start gap-2">
                <div ref={itemComboRef} className="relative min-w-0">
                  <label htmlFor="transfer-item-search" className="mb-1 block text-sm font-medium">Item</label>
                  <div className="relative">
                    <input
                      ref={itemSearchRef}
                      id="transfer-item-search"
                      type="text"
                      placeholder="Search name, SKU, or barcode"
                      value={itemDropdownOpen ? itemSearch : (selectedPickerItem?.name ?? "")}
                      onFocus={() => { setItemSearch(""); setItemPage(1); setItemDropdownOpen(true); }}
                      onChange={(event) => { setItemSearch(event.target.value); setItemPage(1); setItemDropdownOpen(true); }}
                      className="w-full rounded-xl border border-line bg-surface py-2.5 pl-3 pr-11 text-sm outline-none"
                    />
                    <div className="absolute right-1.5 top-1/2 -translate-y-1/2">
                      <BarcodeIconButton onClick={() => setCameraScannerOpen(true)} label="Scan transfer item barcode" />
                    </div>
                  </div>
                  {selectedPickerItem && !itemDropdownOpen && (
                    <p className={`mt-1 text-xs font-medium ${
                      sourceStockLoading ? "text-muted" :
                        (sourceStock.get(selectedPickerItem.id) ?? 0) === 0 ? "text-rose-500" : "text-emerald-600"
                    }`}>
                      {sourceStockLoading
                        ? "Loading available stock…"
                        : fromId
                          ? `Available at source: ${sourceStock.get(selectedPickerItem.id) ?? 0}`
                          : "Select a source location first"}
                    </p>
                  )}
                  {itemDropdownOpen && !itemLoading && !itemLoadFailed && items.length > 0 && (
                    <div className="absolute z-50 mt-1 w-full rounded-xl border border-line bg-white shadow-lg">
                      <ul className="max-h-56 overflow-y-auto">
                        {items.map((item) => {
                          const available = sourceStock.get(item.id) ?? 0;
                          return (
                            <li
                              key={item.id}
                              onMouseDown={() => {
                                setSelectedPickerItem(item);
                                setItemSearch("");
                                setItemPage(1);
                                setItemDropdownOpen(false);
                              }}
                              className="flex cursor-pointer items-center justify-between gap-2 px-3 py-2 text-sm hover:bg-accent hover:text-white"
                            >
                              <span className="min-w-0 truncate">
                                <span className="font-medium">{item.name}</span>
                                <span className="ml-2 text-xs opacity-70">{item.sku}</span>
                              </span>
                              {fromId && <span className="shrink-0 rounded-full bg-surface px-2 py-0.5 text-xs">{available}</span>}
                            </li>
                          );
                        })}
                      </ul>
                      {itemTotalPages > 1 && (
                        <div className="flex items-center justify-between border-t border-line px-3 py-2 text-xs">
                          <button type="button" disabled={itemPage <= 1} onClick={() => setItemPage((page) => page - 1)} className="disabled:opacity-40">Previous</button>
                          <span>Page {itemPage} of {itemTotalPages}</span>
                          <button type="button" disabled={itemPage >= itemTotalPages} onClick={() => setItemPage((page) => page + 1)} className="disabled:opacity-40">Next</button>
                        </div>
                      )}
                    </div>
                  )}
                  {itemDropdownOpen && itemLoading && (
                    <div className="absolute z-50 mt-1 w-full rounded-xl border border-line bg-white px-3 py-2 text-sm text-muted shadow-lg">Loading items…</div>
                  )}
                  {itemDropdownOpen && !itemLoading && !itemLoadFailed && !loading && items.length === 0 && (
                    <div className="absolute z-50 mt-1 w-full rounded-xl border border-line bg-white px-3 py-2 text-sm text-muted shadow-lg">
                      No items found
                    </div>
                  )}
                </div>
                <label className="block text-sm font-medium">
                  Qty
                  <input
                    type="number"
                    min="1"
                    step="1"
                    value={pickerQty}
                    onChange={(event) => setPickerQty(event.target.value)}
                    className={`mt-1 w-full rounded-xl border bg-surface px-3 py-2.5 text-sm outline-none ${
                      pickerQtyExceedsStock ? "border-rose-400" : "border-line"
                    }`}
                  />
                </label>
                <button
                  type="button"
                  onClick={addToBasket}
                  disabled={!selectedPickerItem || sourceStockLoading || !fromId || !Number.isInteger(pickerQtyNum) || pickerQtyNum <= 0 || pickerQtyExceedsStock}
                  className="mt-6 h-[42px] rounded-xl bg-brand px-4 text-sm font-semibold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Add
                </button>
              </div>
              {pickerQtyExceedsStock && (
                <p className="mt-1 text-xs font-medium text-rose-600">
                  Maximum available to add: {availableForSelectedItem}
                </p>
              )}
            </div>

            <label className="block text-xs font-semibold uppercase tracking-wide text-muted">
              Note (optional)
              <textarea
                value={note}
                onChange={(event) => setNote(event.target.value)}
                placeholder="Reason or remarks for this transfer"
                maxLength={500}
                rows={2}
                className="mt-1 w-full resize-none rounded-xl border border-line bg-surface px-3 py-2.5 text-sm font-normal normal-case text-ink outline-none"
              />
            </label>
          </section>

          <section className="flex min-h-72 flex-col rounded-[28px] border border-line bg-white p-6">
            <div>
              <p className="font-mono text-xs uppercase tracking-[0.18em] text-muted">Transfer basket</p>
              <h3 className="mt-1 flex items-center gap-2 text-xl font-bold">
                <Package className="h-5 w-5 text-brand" aria-hidden="true" />
                Items to transfer
              </h3>
            </div>
            {basket.length === 0 ? (
              <div className="mt-5 flex flex-1 items-center justify-center rounded-2xl border border-dashed border-line bg-surface p-8 text-center">
                <p className="text-sm text-muted">Search and add items to build this request.</p>
              </div>
            ) : (
              <div className="mt-4 flex-1 space-y-2 overflow-y-auto">
                {basket.map((line) => (
                  <div key={line.itemId} className="flex items-center gap-3 rounded-2xl border border-line bg-surface px-3 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-ink">{line.name}</p>
                      <p className="font-mono text-xs text-muted">{line.sku}</p>
                    </div>
                    <input
                      type="number"
                      min="1"
                      max={sourceStock.get(line.itemId)}
                      value={line.quantity}
                      aria-label={`Quantity for ${line.name}`}
                      onChange={(event) => updateBasketQty(line.itemId, Number(event.target.value) || 0)}
                      className="w-16 rounded-xl border border-line bg-white px-2 py-1.5 text-center text-sm outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => removeFromBasket(line.itemId)}
                      aria-label={`Remove ${line.name}`}
                      className="rounded-lg p-1.5 text-muted transition hover:bg-rose-50 hover:text-rose-600"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            )}
            <div className="mt-4 flex items-center justify-between border-t border-line pt-4 text-sm">
              <span className="text-muted">{basket.length} line{basket.length !== 1 ? "s" : ""} · {basket.reduce((sum, line) => sum + line.quantity, 0)} units</span>
              <button
                type="button"
                onClick={() => void submitTransfer()}
                disabled={submitting || loading || sourceStockLoading || basket.length === 0 || !fromId || !toId || (fromType === toType && fromId === toId)}
                className="rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {submitting ? "Creating…" : `Create request${basket.length ? ` · ${basket.length}` : ""}`}
              </button>
            </div>
          </section>
        </div>
      )}

      {/* Pending, in-transit, and completed transfers */}
      {activeTab === "history" && <div className="space-y-5">

          {/* Pending */}
          <div className="rounded-[28px] border border-line bg-white p-6">
            <p className="font-mono text-xs uppercase tracking-[0.18em] text-muted xl:shrink-0">Awaiting dispatch</p>
            <h3 className="mt-1 text-xl font-bold xl:shrink-0">Pending transfers</h3>
            {pendingTransfers.length === 0 ? (
              <p className="mt-4 rounded-xl border border-dashed border-line bg-surface p-4 text-sm text-muted">No pending transfers.</p>
            ) : (
              <div className="mt-4 rounded-[20px] border border-line">
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-line text-sm">
                    <thead className="bg-surface text-left text-muted">
                      <tr>
                        <th className="px-4 py-3 font-medium">Transfer #</th>
                        <th className="px-4 py-3 font-medium">From</th>
                        <th className="px-4 py-3 font-medium">To</th>
                        <th className="px-4 py-3 font-medium">Lines</th>
                        <th className="px-4 py-3 font-medium">Status</th>
                        <th className="px-4 py-3 font-medium">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line bg-white">
                      {pendingTransfers.map((t) => (
                        <tr key={t.id}>
                          <td className="px-4 py-3 font-mono text-xs font-semibold">{t.transferNo}</td>
                          <td className="px-4 py-3 text-muted">
                            {getLocationName(t.fromType, t.fromId, outlets, warehouses)}
                            <span className="ml-1 text-xs">({t.fromType})</span>
                          </td>
                          <td className="px-4 py-3 text-muted">
                            {getLocationName(t.toType, t.toId, outlets, warehouses)}
                            <span className="ml-1 text-xs">({t.toType})</span>
                          </td>
                          <td className="px-4 py-3">
                            {getTransferLineCount(t)} line{getTransferLineCount(t) !== 1 ? "s" : ""}
                            {t.items && t.items.length > 0 && (
                              <div className="mt-1 space-y-0.5">
                                {t.items.map((i) => (
                                  <p key={i.id} className="text-xs text-muted">
                                    {i.item?.name ?? i.itemId} × {i.quantity}
                                  </p>
                                ))}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${STATUS_STYLES[t.status]}`}>
                              {t.status}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex gap-2 flex-wrap">
                              <button
                                type="button"
                                onClick={() => viewTransferDetails(t)}
                                disabled={actionLoading === t.id}
                                className="rounded-lg border border-line px-3 py-1.5 text-xs font-semibold text-ink transition hover:border-brand hover:text-brand disabled:opacity-50"
                              >
                                {actionLoading === t.id ? <LoadingSpinner label="Loading…" size="sm" /> : "Review"}
                              </button>
                              <button
                                type="button"
                                onClick={() => dispatch(t)}
                                disabled={actionLoading === t.id}
                                className="rounded-lg bg-sky-100 px-3 py-1.5 text-xs font-semibold text-sky-700 transition hover:bg-sky-200 disabled:opacity-50"
                              >
                                Dispatch
                              </button>
                              <button
                                type="button"
                                onClick={() => cancel(t)}
                                disabled={actionLoading === t.id}
                                className="rounded-lg bg-rose-100 px-3 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-200 disabled:opacity-50"
                              >
                                Cancel
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>

          {/* In transit */}
          <div className="rounded-[28px] border border-line bg-white p-6">
            <p className="font-mono text-xs uppercase tracking-[0.18em] text-muted xl:shrink-0">In transit</p>
            <h3 className="mt-1 text-xl font-bold xl:shrink-0">Dispatched — awaiting receipt</h3>
            {dispatchedTransfers.length === 0 ? (
              <p className="mt-4 rounded-xl border border-dashed border-line bg-surface p-4 text-sm text-muted">No transfers in transit.</p>
            ) : (
              <div className="mt-4 rounded-[20px] border border-line">
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-line text-sm">
                    <thead className="bg-surface text-left text-muted">
                      <tr>
                        <th className="px-4 py-3 font-medium">Transfer #</th>
                        <th className="px-4 py-3 font-medium">From</th>
                        <th className="px-4 py-3 font-medium">To</th>
                        <th className="px-4 py-3 font-medium">Lines</th>
                        <th className="px-4 py-3 font-medium">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line bg-white">
                      {dispatchedTransfers.map((t) => (
                        <tr key={t.id}>
                          <td className="px-4 py-3 font-mono text-xs font-semibold">{t.transferNo}</td>
                          <td className="px-4 py-3 text-muted">
                            {getLocationName(t.fromType, t.fromId, outlets, warehouses)}
                          </td>
                          <td className="px-4 py-3 text-muted">
                            {getLocationName(t.toType, t.toId, outlets, warehouses)}
                          </td>
                          <td className="px-4 py-3">
                            {getTransferLineCount(t)} line{getTransferLineCount(t) !== 1 ? "s" : ""}
                            {t.items && t.items.length > 0 && (
                              <div className="mt-1 space-y-0.5">
                                {t.items.map((i) => (
                                  <p key={i.id} className="text-xs text-muted">
                                    {i.item?.name ?? i.itemId} × {i.quantity}
                                  </p>
                                ))}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <button
                              type="button"
                              onClick={() => openReceiveConfirmation(t)}
                              disabled={actionLoading === t.id}
                              className="rounded-lg bg-emerald-100 px-3 py-1.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-200 disabled:opacity-50"
                            >
                              {actionLoading === t.id ? "Processing…" : "Mark Received"}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>

          {/* Completed / Cancelled */}
          <div className="rounded-[28px] border border-line bg-white p-6">
            <p className="font-mono text-xs uppercase tracking-[0.18em] text-muted xl:shrink-0">History</p>
            <h3 className="mt-1 text-xl font-bold xl:shrink-0">Completed &amp; cancelled</h3>
            {recentDone.length === 0 ? (
              <p className="mt-4 rounded-xl border border-dashed border-line bg-surface p-4 text-sm text-muted">No completed transfers yet.</p>
            ) : (
              <div className="mt-4 rounded-[20px] border border-line">
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-line text-sm">
                    <thead className="bg-surface text-left text-muted">
                      <tr>
                        <th className="px-4 py-3 font-medium">Transfer #</th>
                        <th className="px-4 py-3 font-medium">From → To</th>
                        <th className="px-4 py-3 font-medium">Lines</th>
                        <th className="px-4 py-3 font-medium">Status</th>
                        <th className="px-4 py-3 font-medium">Date</th>
                        <th className="px-4 py-3 font-medium">Details</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line bg-white">
                      {recentDone.map((t) => (
                        <tr key={t.id}>
                          <td className="px-4 py-3 font-mono text-xs font-semibold">{t.transferNo}</td>
                          <td className="px-4 py-3 text-muted">
                            {getLocationName(t.fromType, t.fromId, outlets, warehouses)} →{" "}
                            {getLocationName(t.toType, t.toId, outlets, warehouses)}
                          </td>
                          <td className="px-4 py-3 text-muted">{getTransferLineCount(t)}</td>
                          <td className="px-4 py-3">
                            <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${STATUS_STYLES[t.status]}`}>
                              {t.status}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-muted">
                            {new Date(t.createdAt).toLocaleDateString()}
                          </td>
                          <td className="px-4 py-3">
                            <button
                              type="button"
                              onClick={() => viewTransferDetails(t)}
                              disabled={actionLoading === t.id}
                              className="rounded-lg border border-line px-3 py-1.5 text-xs font-semibold text-ink transition hover:border-brand hover:text-brand disabled:opacity-50"
                            >
                              {actionLoading === t.id ? <LoadingSpinner label="Loading…" size="sm" /> : "View items"}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </div>}

      {receiveDraft && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/60 p-4">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="receive-transfer-title"
            className="w-full max-w-2xl rounded-2xl border border-line bg-white p-5 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="font-mono text-xs uppercase tracking-wide text-muted">{receiveDraft.transfer.transferNo}</p>
                <h2 id="receive-transfer-title" className="mt-1 text-lg font-bold">Confirm received quantities</h2>
              </div>
              <button
                type="button"
                onClick={() => { setReceiveDraft(null); setReceiveError(null); }}
                disabled={actionLoading === receiveDraft.transfer.id}
                className="rounded-lg border border-line px-3 py-1.5 text-sm font-medium text-muted hover:text-ink disabled:opacity-50"
              >
                Close
              </button>
            </div>

            <p className="mt-2 text-sm text-muted">Enter the quantity physically received for each item. Use 0 for missing items.</p>

            <div className="mt-4 max-h-[50vh] divide-y divide-line overflow-y-auto border-y border-line">
              {receiveDraft.items.map((item) => (
                <div key={item.transferItemId} className="grid grid-cols-[minmax(0,1fr)_8rem] items-center gap-4 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-ink">{item.name}</p>
                    <p className="mt-0.5 text-xs text-muted">{item.sku} · {item.requestedQty} requested</p>
                  </div>
                  <label className="block text-xs font-medium text-muted">
                    Received
                    <input
                      type="number"
                      min="0"
                      max={item.requestedQty}
                      step="1"
                      value={item.receivedQty}
                      onChange={(event) => updateReceivedQty(item.transferItemId, event.target.value)}
                      aria-label={`Received quantity for ${item.name}`}
                      className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-brand"
                    />
                  </label>
                </div>
              ))}
            </div>

            {receiveError && <p role="alert" className="mt-3 text-sm font-medium text-rose-600">{receiveError}</p>}

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => { setReceiveDraft(null); setReceiveError(null); }}
                disabled={actionLoading === receiveDraft.transfer.id}
                className="rounded-lg border border-line px-4 py-2 text-sm font-semibold text-muted hover:text-ink disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmReceipt}
                disabled={actionLoading === receiveDraft.transfer.id}
                className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {actionLoading === receiveDraft.transfer.id ? "Confirming…" : "Confirm receipt"}
              </button>
            </div>
          </section>
        </div>
      )}

      {detailTransfer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/60 p-4">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="transfer-details-title"
            className="w-full max-w-2xl rounded-2xl border border-line bg-white p-5 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="font-mono text-xs uppercase tracking-wide text-muted">{detailTransfer.transferNo}</p>
                <h2 id="transfer-details-title" className="mt-1 text-lg font-bold">
                  {detailTransfer.status === "PENDING" ? "Review items before dispatch" : "Transferred items"}
                </h2>
                <p className="mt-1 text-sm text-muted">
                  {getLocationName(detailTransfer.fromType, detailTransfer.fromId, outlets, warehouses)} → {getLocationName(detailTransfer.toType, detailTransfer.toId, outlets, warehouses)}
                </p>
                {detailTransfer.status === "PENDING" && (
                  <p className="mt-1 text-xs text-muted">Check the items and quantities before dispatching.</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setDetailTransfer(null)}
                className="rounded-lg border border-line px-3 py-1.5 text-sm font-medium text-muted hover:text-ink"
              >
                Close
              </button>
            </div>

            <div className="mt-4 max-h-[55vh] overflow-y-auto border-y border-line">
              <div className={`grid ${detailTransfer.status === "PENDING" ? "grid-cols-[minmax(0,1fr)_5rem]" : "grid-cols-[minmax(0,1fr)_4.25rem_4.25rem_4.25rem]"} gap-2 border-b border-line py-2 text-right text-xs font-semibold uppercase text-muted`}>
                <span className="text-left">Item</span>
                {detailTransfer.status === "PENDING" ? (
                  <span>Quantity</span>
                ) : (
                  <>
                    <span>Sent</span>
                    <span>Received</span>
                    <span>Short</span>
                  </>
                )}
              </div>
              {detailTransfer.items && detailTransfer.items.length > 0 ? (
                detailTransfer.items.map((item) => {
                  const receivedQty = item.receivedQty ?? 0;
                  return (
                    <div key={item.id} className={`grid ${detailTransfer.status === "PENDING" ? "grid-cols-[minmax(0,1fr)_5rem]" : "grid-cols-[minmax(0,1fr)_4.25rem_4.25rem_4.25rem]"} items-center gap-2 border-b border-line py-3 text-right text-sm last:border-b-0`}>
                      <div className="min-w-0 text-left">
                        <p className="truncate font-medium text-ink">{item.item?.name ?? item.itemId}</p>
                        <p className="mt-0.5 truncate text-xs text-muted">{item.item?.sku ?? item.itemId}</p>
                      </div>
                      <span>{item.quantity}</span>
                      {detailTransfer.status !== "PENDING" && (
                        <>
                          <span>{receivedQty}</span>
                          <span className={receivedQty < item.quantity ? "font-semibold text-amber-700" : "text-muted"}>
                            {Math.max(0, item.quantity - receivedQty)}
                          </span>
                        </>
                      )}
                    </div>
                  );
                })
              ) : (
                <p className="py-4 text-center text-sm text-muted">No items are available for this transfer.</p>
              )}
            </div>

            {detailTransfer.status !== "PENDING" && (
              <p className="mt-3 text-xs text-muted">Short = sent quantity minus received quantity.</p>
            )}
          </section>
        </div>
      )}
      <CameraBarcodeScannerModal
        open={cameraScannerOpen}
        onClose={() => setCameraScannerOpen(false)}
        onDetected={(code) => {
          setItemSearch(code);
          setItemPage(1);
          setItemDropdownOpen(true);
        }}
        title="Scan transfer item barcode"
      />
    </div>
  );
}
