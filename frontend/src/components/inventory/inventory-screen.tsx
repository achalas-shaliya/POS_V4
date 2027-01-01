"use client";

import { LoadingSkeleton } from "@/components/shared/loading-skeleton";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import {
  api,
  type BrandRecord,
  type CategoryRecord,
  type InventoryStockRow,
  type ItemRecord,
  type OutletRecord,
  type PriceTierRecord,
  type ReturnStockRow,
  type StockMovementRecord,
  type SupplierReturnRecord,
  type WarehouseRecord,
} from "@/lib/api";
import { useBarcodeScanner } from "@/lib/use-barcode-scanner";
import { useRealtimeRefresh } from "@/lib/use-realtime-refresh";
import { CameraBarcodeScannerModal } from "@/components/pos/camera-barcode-scanner-modal";
import { BarcodeIconButton } from "@/components/shared/barcode-icon-button";
import { ItemBarcodePrintModal } from "./item-barcode-print-modal";
import {
  AlertTriangle,
  Award,
  ChevronDown,
  History,
  Package,
  PackagePlus,
  Pencil,
  Printer,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Store,
  Tags,
  Truck,
  Warehouse,
  Wrench,
} from "lucide-react";

type ItemType = "ACCESSORY" | "SPARE_PART" | "TOOL" | "SERVICE";
type UnitType = "PIECE" | "BOX" | "SET" | "PAIR";

type CreateItemForm = {
  sku: string;
  barcode: string;
  name: string;
  description: string;
  type: ItemType;
  unit: UnitType;
  costPrice: string;
  sellingPrice: string;
  discountPrice: string;
  categoryId: string;
  brandId: string;
};

type CreateCategoryForm = {
  name: string;
  description: string;
};

type CreateBrandForm = {
  name: string;
  description: string;
};

const ITEM_TYPES: ItemType[] = ["ACCESSORY", "SPARE_PART", "TOOL", "SERVICE"];
const UNIT_TYPES: UnitType[] = ["PIECE", "BOX", "SET", "PAIR"];

const inferCategoryId = (name: string, categories: CategoryRecord[]) => {
  const normalized = name.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const ruleSets: Array<{ name: string; pattern: RegExp }> = [
    { name: "BACKCOVERS", pattern: /\b(back|rear)\s*cover|backcover/ },
    { name: "TEMPERDS", pattern: /\b(tempered|temperd|tempre|screen\s*protector|guard)\b/ },
    { name: "DISPLAY", pattern: /\b(display|dispaly|lcd|oled|touch\s*glass|screen)\b/ },
    { name: "OUT KEY", pattern: /\bouter\s*key\b/ },
    { name: "CHARGING FLEX", pattern: /\b(power\s*riban|power\s*ribbon|ribbon|flex|volume\s*key|power\s*key|button)\b/ },
    { name: "CHARGER DOCK", pattern: /\b(charging\s*dock|charger\s*dock)\b/ },
    { name: "CHARGER DOCK", pattern: /\b(port|connector)\b/ },
    { name: "CAM GLASS", pattern: /\b(cam\s*glass|camera\s*glass)\b/ },
    { name: "CAM GLASS", pattern: /\b(camera|cam)\b/ },
    { name: "BATTERYS", pattern: /\b(battery)\b/ },
    { name: "SPEAKER - REPAIR", pattern: /\b(speaker).*\b(repair)\b/ },
    { name: "SPEAKERS", pattern: /\b(speaker|microphone|mic|spk)\b/ },
    { name: "POWER BANK", pattern: /\b(power\s*bank|powerbank)\b/ },
    { name: "CAR CHARGER", pattern: /\b(car\s*charger)\b/ },
    { name: "PHONE CHARGERS", pattern: /\b(phone\s*charger|wall\s*charger)\b/ },
    { name: "POWER CABLE", pattern: /\b(power\s*cable)\b/ },
    { name: "EARBUDS", pattern: /\b(earbuds|earbud)\b/ },
    { name: "EARPHONES", pattern: /\b(earphones|earphone|headphone|head\s*set)\b/ },
    { name: "PHONES", pattern: /\bphone\b/ },
    { name: "CHARGING CABLES", pattern: /\b(cable|charging|usb|lightning|type\s*c|data\s*cable)\b/ },
    { name: "BACKCOVERS", pattern: /\b(case|cover|backcover|back\s*cover)\b/ },
  ];

  for (const rule of ruleSets) {
    if (rule.pattern.test(normalized)) {
      return categories.find((category) => category.name === rule.name)?.id ?? "";
    }
  }
  return "";
};

const EMPTY_CREATE_ITEM_FORM: CreateItemForm = {
  sku: "",
  barcode: "",
  name: "",
  description: "",
  type: "ACCESSORY",
  unit: "PIECE",
  costPrice: "",
  sellingPrice: "",
  discountPrice: "0",
  categoryId: "",
  brandId: "",
};

const EMPTY_CREATE_CATEGORY_FORM: CreateCategoryForm = {
  name: "",
  description: "",
};

const EMPTY_CREATE_BRAND_FORM: CreateBrandForm = {
  name: "",
  description: "",
};

type TableRow = InventoryStockRow;

const PAGE_SIZE = 15;
const STOCK_SUGGESTION_LIMIT = 8;
const RESTOCK_HISTORY_PAGE_SIZE = 500;

type RestockHistoryBatch = {
  id: string;
  batchId: string | null;
  createdAt: string;
  warehouseId: string | null;
  receivedBy: string | null;
  totalQuantity: number;
  movements: StockMovementRecord[];
};

const generateInternalEan13 = () => {
  const randomDigits = crypto.getRandomValues(new Uint8Array(10));
  const body = `20${Array.from(randomDigits, (digit) => digit % 10).join("")}`;
  const weightedSum = Array.from(body, Number).reduce(
    (sum, digit, index) => sum + digit * (index % 2 === 0 ? 1 : 3),
    0,
  );
  const checkDigit = (10 - (weightedSum % 10)) % 10;
  return `${body}${checkDigit}`;
};

export function InventoryScreen() {
  const session = api.getSession();
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [warehouseFilter, setWarehouseFilter] = useState("ALL");
  const [rows, setRows] = useState<TableRow[]>([]);
  const [stockTotal, setStockTotal] = useState(0);
  const [stockTotalUnits, setStockTotalUnits] = useState(0);
  const [stockLowCount, setStockLowCount] = useState(0);
  const [stockLoading, setStockLoading] = useState(false);
  const [stockReady, setStockReady] = useState(false);
  const [stockRefreshKey, setStockRefreshKey] = useState(0);
  const [stockError, setStockError] = useState<string | null>(null);
  const [lowStockSuggestions, setLowStockSuggestions] = useState<TableRow[]>([]);
  const [warehouses, setWarehouses] = useState<WarehouseRecord[]>([]);
  const [outlets, setOutlets] = useState<OutletRecord[]>([]);
  const [items, setItems] = useState<ItemRecord[]>([]);
  const [categories, setCategories] = useState<CategoryRecord[]>([]);
  const [brands, setBrands] = useState<BrandRecord[]>([]);
  const [createItemForm, setCreateItemForm] = useState<CreateItemForm>(EMPTY_CREATE_ITEM_FORM);
  const [creatingItem, setCreatingItem] = useState(false);
  // Edit item
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [editingStockRows, setEditingStockRows] = useState<TableRow[]>([]);
  const [editingStockLoading, setEditingStockLoading] = useState(false);
  const [editItemForm, setEditItemForm] = useState<CreateItemForm>(EMPTY_CREATE_ITEM_FORM);
  const [savingEdit, setSavingEdit] = useState(false);
  const [barcodePrintOpen, setBarcodePrintOpen] = useState(false);
  const [barcodePrintItem, setBarcodePrintItem] = useState<{
    id: string;
    name: string;
    sku: string;
    barcode: string;
    quantity: number;
    sellingPrice: number | string;
    shopName: string;
  } | null>(null);
  // Tier management (for edit item panel)
  const [editItemTiers, setEditItemTiers] = useState<import("@/lib/api").PriceTierRecord[]>([]);
  const [tiersLoading, setTiersLoading] = useState(false);
  const [showAllTiers, setShowAllTiers] = useState(false);
  const [editingTierId, setEditingTierId] = useState<string | null>(null);
  const [editTierForm, setEditTierForm] = useState({ label: "", sellingPrice: "", discountPrice: "", note: "" });
  const [savingTier, setSavingTier] = useState(false);
  const [showNewTierForm, setShowNewTierForm] = useState(false);
  const [newTierForm, setNewTierForm] = useState({ label: "", costPrice: "", sellingPrice: "", discountPrice: "", quantity: "", note: "" });
  // Min-stock editing (map of rowId → input value)
  const [minValues, setMinValues] = useState<Record<string, string>>({});
  // Min-stock for new item creation (map of locationId → value)
  const [createMinValues, setCreateMinValues] = useState<Record<string, string>>({}); 
  const [createCategoryForm, setCreateCategoryForm] = useState<CreateCategoryForm>(
    EMPTY_CREATE_CATEGORY_FORM,
  );
  const [createBrandForm, setCreateBrandForm] = useState<CreateBrandForm>(EMPTY_CREATE_BRAND_FORM);
  const [creatingCategory, setCreatingCategory] = useState(false);
  const [creatingBrand, setCreatingBrand] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [tablePage, setTablePage] = useState(1);
  const [catalogRefreshKey, setCatalogRefreshKey] = useState(0);
  const [activeTab, setActiveTab] = useState<"return-stock" | "stock" | "services" | "category" | "brand" | "restock">("stock");
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [cameraScannerOpen, setCameraScannerOpen] = useState(false);
  const [cameraScannerTarget, setCameraScannerTarget] = useState<"stock" | "edit-barcode" | "create-barcode" | "modal-barcode" | "restock-item">("stock");
  const stockSearchInputRef = useRef<HTMLInputElement | null>(null);
  const editStockRequestId = useRef(0);

  const [returnStockRows, setReturnStockRows] = useState<ReturnStockRow[]>([]);
  const [supplierReturns, setSupplierReturns] = useState<SupplierReturnRecord[]>([]);
  const [returnStockLoading, setReturnStockLoading] = useState(false);
  const [returnStockError, setReturnStockError] = useState<string | null>(null);
  const [supplierOutletId, setSupplierOutletId] = useState("");
  const [supplierItemId, setSupplierItemId] = useState("");
  const [supplierQty, setSupplierQty] = useState("1");
  const [supplierName, setSupplierName] = useState("");
  const [supplierNote, setSupplierNote] = useState("");
  const [supplierSubmitting, setSupplierSubmitting] = useState(false);

  // Restock — bulk batch
  type RestockMode = "purchase" | "adjust";
  type RestockView = "batch" | "history";
  type BulkLine = {
    id: string; itemId: string; qty: string;
    locationId: string; locationType: "WAREHOUSE" | "OUTLET"; note: string;
    // purchase-only tier fields
    unitCost?: string;
    tierId?: string;
    tierLabel?: string;
    tierSellingPrice?: string;
    defaultSellingPrice?: string;
    newTierLabel?: string;
    newTierSellingPrice?: string;
    newTierDiscountPrice?: string;
  };
  const [restockMode, setRestockMode] = useState<RestockMode>("purchase");
  const [restockView, setRestockView] = useState<RestockView>("batch");
  const [restockHistory, setRestockHistory] = useState<StockMovementRecord[]>([]);
  const [restockHistoryWarehouses, setRestockHistoryWarehouses] = useState<WarehouseRecord[]>([]);
  const [restockHistoryPage, setRestockHistoryPage] = useState(1);
  const [restockHistoryTotal, setRestockHistoryTotal] = useState(0);
  const [restockHistoryRefreshKey, setRestockHistoryRefreshKey] = useState(0);
  const [restockHistoryLoading, setRestockHistoryLoading] = useState(false);
  const [restockHistoryError, setRestockHistoryError] = useState<string | null>(null);
  const [expandedRestockBatches, setExpandedRestockBatches] = useState<Set<string>>(new Set());
  // Shared location for purchase batches
  const [sharedLocationId,   setSharedLocationId]   = useState("");
  const [sharedLocationType, setSharedLocationType] = useState<"WAREHOUSE" | "OUTLET">("WAREHOUSE");
  // Growing lines
  const [bulkLines, setBulkLines] = useState<BulkLine[]>([]);
  // "Add line" row inputs
  const [addItemId,     setAddItemId]     = useState("");
  const [addItemSearch, setAddItemSearch] = useState("");
  const [addItemOpen,   setAddItemOpen]   = useState(false);
  const [addQty,        setAddQty]        = useState("");
  const [addLocId,    setAddLocId]    = useState("");
  const [addLocType,  setAddLocType]  = useState<"WAREHOUSE" | "OUTLET">("WAREHOUSE");
  const [addNote,     setAddNote]     = useState("");
  // Purchase-mode tier inputs
  const [addUnitCost,            setAddUnitCost]            = useState("");
  const [addDefaultSellingPrice, setAddDefaultSellingPrice] = useState("");
  const [addTierMode,            setAddTierMode]            = useState<"none" | "existing" | "new">("none");
  const [addExistingTierId,      setAddExistingTierId]      = useState("");
  const [addNewTierLabel,        setAddNewTierLabel]        = useState("");
  const [addNewTierSellingPrice, setAddNewTierSellingPrice] = useState("");
  const [addNewTierDiscountPrice,setAddNewTierDiscountPrice]= useState("");
  const [itemTiers,              setItemTiers]              = useState<PriceTierRecord[]>([]);
  const [loadingTiers,           setLoadingTiers]           = useState(false);
  const [currentLocationQty, setCurrentLocationQty] = useState<number | null>(null);
  const [loadingLocationQty, setLoadingLocationQty] = useState(false);
  const [restocking,  setRestocking]  = useState(false);
  const [newRestockItemOpen, setNewRestockItemOpen] = useState(false);
  const [newRestockItemError, setNewRestockItemError] = useState<string | null>(null);
  let lineCounter = 0;

  const deferredSearch = useDeferredValue(search);
  const normalizedSearch = deferredSearch.trim().toLowerCase();
  const sessionKey = session?.accessToken ?? "";
  const selectedRestockItem = items.find((item) => item.id === addItemId);
  const canSelectRestockItem = restockMode === "purchase"
    ? Boolean(sharedLocationId)
    : Boolean(addLocId);

  useEffect(() => {
    if (!sessionKey || activeTab !== "restock" || restockView !== "history") return;
    let active = true;
    setRestockHistoryLoading(true);
    setRestockHistoryError(null);
    void Promise.all([
      api.getStockMovements({
        movementType: "PURCHASE",
        page: restockHistoryPage,
        limit: RESTOCK_HISTORY_PAGE_SIZE,
      }),
      api.listWarehouses({ includeInactive: true }),
    ]).then(([response, warehouseRecords]) => {
      if (!active) return;
      setRestockHistory((current) => restockHistoryPage === 1 ? response.data : [...current, ...response.data]);
      setRestockHistoryWarehouses(warehouseRecords);
      if (restockHistoryPage === 1) setExpandedRestockBatches(new Set());
      setRestockHistoryTotal(response.meta?.total ?? response.data.length);
    }).catch((err) => {
      if (active) {
        setRestockHistoryError(err instanceof Error ? err.message : "Failed to load restocking history.");
      }
    }).finally(() => {
      if (active) setRestockHistoryLoading(false);
    });
    return () => { active = false; };
  }, [sessionKey, activeTab, restockView, restockHistoryPage, restockHistoryRefreshKey]);

  const restockHistoryBatches = useMemo(() => {
    const batches = new Map<string, RestockHistoryBatch>();
    for (const movement of restockHistory) {
      const batchId = movement.referenceId;
      const id = batchId ? `batch:${batchId}` : `legacy:${movement.id}`;
      const batch = batches.get(id);
      if (batch) {
        batch.movements.push(movement);
        batch.totalQuantity += movement.quantity;
        if (new Date(movement.createdAt) > new Date(batch.createdAt)) batch.createdAt = movement.createdAt;
        continue;
      }
      batches.set(id, {
        id,
        batchId,
        createdAt: movement.createdAt,
        warehouseId: movement.toType === "WAREHOUSE" ? movement.toId : null,
        receivedBy: movement.createdByUser?.fullName ?? null,
        totalQuantity: movement.quantity,
        movements: [movement],
      });
    }
    return Array.from(batches.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
  }, [restockHistory]);

  const toggleRestockBatch = (batchId: string) => {
    setExpandedRestockBatches((current) => {
      const next = new Set(current);
      if (next.has(batchId)) next.delete(batchId);
      else next.add(batchId);
      return next;
    });
  };

  const handleBarcodeScan = useCallback((code: string) => {
    setSearch(code);
  }, []);

  useBarcodeScanner({
    enabled: !!session,
    targetRef: stockSearchInputRef,
    onScan: handleBarcodeScan,
  });

  const loadAllItems = async (): Promise<ItemRecord[]> => {
    const pageSize = 500;
    const allItems: ItemRecord[] = [];
    let page = 1;
    let total = 0;

    do {
      const response = await api.listItems({ page, limit: pageSize, isActive: true });
      allItems.push(...response.data);
      total = response.meta?.total ?? allItems.length;
      page += 1;
    } while (allItems.length < total);

    return allItems;
  };

  const loadReturnStockViews = useCallback(async () => {
    setReturnStockLoading(true);
    setReturnStockError(null);
    try {
      const [stockData, supplierData] = await Promise.all([
        api.getReturnStock(),
        api.listSupplierReturns({ page: 1, limit: 100 }),
      ]);
      setReturnStockRows(stockData);
      setSupplierReturns(supplierData.data);
    } catch (err) {
      setReturnStockError(err instanceof Error ? err.message : "Failed to load return stock data");
    } finally {
      setReturnStockLoading(false);
    }
  }, []);

  useRealtimeRefresh(() => {
    setCatalogRefreshKey((current) => current + 1);
    setStockRefreshKey((current) => current + 1);
    setRestockHistoryRefreshKey((current) => current + 1);
    setRestockHistoryPage(1);
    void loadReturnStockViews();
  });

  useEffect(() => {
    const bootstrap = async () => {
      if (!sessionKey) {
        setLoading(false);
        return;
      }

      try {
        const [warehouseData, outletData, itemData, categoryData, brandData] = await Promise.all([
          api.listWarehouses(),
          api.listOutlets(),
          loadAllItems(),
          api.listCategories(),
          api.listBrands(),
        ]);

        setWarehouses(warehouseData);
        setOutlets(outletData);
        setItems(itemData);
        setSupplierOutletId((current) => current || outletData[0]?.id || "");
        setSupplierItemId((current) => current || itemData.find((item) => item.type !== "SERVICE")?.id || "");
        setCategories(categoryData);
        setBrands(brandData);
        setCreateItemForm((current) => ({
          ...current,
          categoryId: current.categoryId || categoryData[0]?.id || "",
          brandId: current.brandId || brandData[0]?.id || "",
        }));

        setStockReady(true);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load inventory data");
      } finally {
        setLoading(false);
      }
    };

    void bootstrap();
  }, [sessionKey, catalogRefreshKey]);

  useEffect(() => {
    if (restockMode !== "purchase" || !addItemId) {
      setItemTiers([]);
      setCurrentLocationQty(null);
      setLoadingTiers(false);
      setLoadingLocationQty(false);
      return;
    }

    let active = true;
    setCurrentLocationQty(null);
    setLoadingTiers(true);
    setLoadingLocationQty(Boolean(sharedLocationId));

    const loadRestockDetails = async () => {
      try {
        const [tiers, stockResponse] = await Promise.all([
          api.listPriceTiers(addItemId, true),
          sharedLocationId && selectedRestockItem
            ? api.getWarehouseStock(sharedLocationId, {
              page: 1,
              limit: 500,
              search: selectedRestockItem.sku,
            })
            : Promise.resolve(null),
        ]);
        if (!active) return;
        setItemTiers(tiers);
        const stockRow = stockResponse?.data.find((row) => row.item.id === addItemId);
        setCurrentLocationQty(stockRow?.quantity ?? 0);
      } catch (err) {
        if (active) {
          setItemTiers([]);
          setCurrentLocationQty(null);
          setError(err instanceof Error ? err.message : "Failed to load item stock details");
        }
      } finally {
        if (active) {
          setLoadingTiers(false);
          setLoadingLocationQty(false);
        }
      }
    };

    void loadRestockDetails();
    return () => { active = false; };
  }, [restockMode, addItemId, sharedLocationId, sharedLocationType, selectedRestockItem]);

  useEffect(() => {
    if (!stockReady) return;
    let active = true;
    const [locationType, locationId] = warehouseFilter === "ALL" ? ["", ""] : warehouseFilter.split(":");
    const loadPage = async () => {
      setStockLoading(true);
      setStockError(null);
      try {
        const response = await api.getInventoryStock({
          page: tablePage,
          limit: PAGE_SIZE,
          search: normalizedSearch || undefined,
          lowStockOnly,
          locationType: locationType === "WAREHOUSE" || locationType === "OUTLET" ? locationType : undefined,
          locationId: locationId || undefined,
        });
        if (!active) return;
        setRows(response.data);
        setStockTotal(response.meta?.total ?? response.data.length);
        setStockTotalUnits(response.meta?.totalUnits ?? 0);
        setStockLowCount(response.meta?.lowStockCount ?? 0);
        const lastPage = Math.max(1, response.meta?.totalPages ?? 1);
        if (tablePage > lastPage) setTablePage(lastPage);
      } catch (err) {
        if (active) {
          setRows([]);
          setStockTotal(0);
          setStockTotalUnits(0);
          setStockLowCount(0);
          setStockError(err instanceof Error ? err.message : "Failed to load stock");
        }
      } finally {
        if (active) setStockLoading(false);
      }
    };
    void loadPage();
    return () => { active = false; };
  }, [stockReady, stockRefreshKey, tablePage, normalizedSearch, warehouseFilter, lowStockOnly]);

  useEffect(() => {
    if (!stockReady) return;
    let active = true;
    api.getInventoryStock({ page: 1, limit: STOCK_SUGGESTION_LIMIT, lowStockOnly: true })
      .then((response) => {
        if (active) setLowStockSuggestions(response.data);
      })
      .catch((err) => {
        if (active) {
          setLowStockSuggestions([]);
          setError(err instanceof Error ? err.message : "Failed to load low-stock suggestions");
        }
      });
    return () => { active = false; };
  }, [stockReady, stockRefreshKey]);

  useEffect(() => {
    if (!sessionKey) return;
    void loadReturnStockViews();
  }, [sessionKey, loadReturnStockViews]);

  const lowStockCount = stockLowCount;
  const totalUnits = stockTotalUnits;
  const totalPages = Math.max(1, Math.ceil(stockTotal / PAGE_SIZE));
  const pagedRows = rows;

  // Reset to page 1 whenever filters change
  useEffect(() => { setTablePage(1); }, [normalizedSearch, warehouseFilter, lowStockOnly]);

  const createItem = async () => {
    if (
      !createItemForm.sku.trim() ||
      !createItemForm.name.trim() ||
      !createItemForm.categoryId ||
      Number(createItemForm.costPrice) < 0 ||
      Number(createItemForm.sellingPrice) < 0
    ) {
      setError("Please fill all required item fields correctly.");
      return;
    }

    setCreatingItem(true);
    try {
      setError(null);
      setMessage(null);
      const created = await api.createItem({
        sku: createItemForm.sku.trim(),
        barcode: createItemForm.barcode.trim() || null,
        name: createItemForm.name.trim(),
        description: createItemForm.description.trim() || undefined,
        type: createItemForm.type,
        unit: createItemForm.unit,
        costPrice: Number(createItemForm.costPrice),
        sellingPrice: Number(createItemForm.sellingPrice),
        discountPrice: Number(createItemForm.discountPrice) || 0,
        categoryId: createItemForm.categoryId,
        brandId: createItemForm.brandId || undefined,
      });

      const [itemRows, warehouseData, outletData] = await Promise.all([
        loadAllItems(),
        api.listWarehouses(),
        api.listOutlets(),
      ]);

      setCreateItemForm((current) => ({
        ...EMPTY_CREATE_ITEM_FORM,
        type: current.type,
        unit: current.unit,
        categoryId: current.categoryId,
        brandId: current.brandId,
      }));

      // Set min stock per location where user entered a value
      const allLocs = [
        ...warehouseData.map((w) => ({ id: w.id, type: "WAREHOUSE" as const })),
        ...outletData.map((o) => ({ id: o.id, type: "OUTLET" as const })),
      ];
      if (createItemForm.type !== "SERVICE") {
        await Promise.all(
          allLocs
            .filter((l) => createMinValues[l.id] && createMinValues[l.id] !== "")
            .map((l) => {
              const minQty = parseInt(createMinValues[l.id], 10);
              if (!isNaN(minQty) && minQty >= 0) {
                return api.setMinStock({ locationType: l.type, locationId: l.id, itemId: created.id, minQuantity: minQty });
              }
            })
        );
      }
      setCreateMinValues({});

      setItems(itemRows);
      setStockRefreshKey((key) => key + 1);
      setTablePage(1);
      setMessage(`Item ${created.name} created.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create item");
    } finally {
      setCreatingItem(false);
    }
  };

  const createCategory = async () => {
    if (!createCategoryForm.name.trim()) {
      setError("Category name is required.");
      return;
    }

    setCreatingCategory(true);
    try {
      setError(null);
      setMessage(null);
      const created = await api.createCategory({
        name: createCategoryForm.name.trim(),
        description: createCategoryForm.description.trim() || undefined,
      });

      const categoryData = await api.listCategories();
      setCategories(categoryData);
      setCreateItemForm((current) => ({ ...current, categoryId: created.id }));
      setCreateCategoryForm(EMPTY_CREATE_CATEGORY_FORM);
      setMessage(`Category ${created.name} created.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create category");
    } finally {
      setCreatingCategory(false);
    }
  };

  const createBrand = async () => {
    if (!createBrandForm.name.trim()) {
      setError("Brand name is required.");
      return;
    }

    setCreatingBrand(true);
    try {
      setError(null);
      setMessage(null);
      const created = await api.createBrand({
        name: createBrandForm.name.trim(),
        description: createBrandForm.description.trim() || undefined,
      });

      const brandData = await api.listBrands();
      setBrands(brandData);
      setCreateItemForm((current) => ({ ...current, brandId: created.id }));
      setCreateBrandForm(EMPTY_CREATE_BRAND_FORM);
      setMessage(`Brand ${created.name} created.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create brand");
    } finally {
      setCreatingBrand(false);
    }
  };

  const openEditItem = (item: ItemRecord) => {
    setEditingItemId(item.id);
    setShowAllTiers(false);
    setEditingTierId(null);
    setShowNewTierForm(false);
    setNewTierForm({ label: "", costPrice: "", sellingPrice: "", discountPrice: "", quantity: "", note: "" });
    // Load tiers
    setTiersLoading(true);
    api.listPriceTiers(item.id, true)
      .then((tiers) => setEditItemTiers(tiers))
      .catch(() => setEditItemTiers([]))
      .finally(() => setTiersLoading(false));
    setEditItemForm({
      sku: item.sku,
      barcode: item.barcode ?? "",
      name: item.name,
      description: item.description ?? "",
      type: item.type ?? "ACCESSORY",
      unit: item.unit ?? "PIECE",
      costPrice: item.costPrice != null ? String(item.costPrice) : "",
      sellingPrice: item.sellingPrice != null ? String(item.sellingPrice) : "",
      discountPrice: item.discountPrice != null ? String(item.discountPrice) : "0",
      categoryId: item.category?.id ?? "",
      brandId: item.brand?.id ?? "",
    });
    setEditingStockRows([]);
    setMinValues({});
    setEditingStockLoading(true);
    const requestId = ++editStockRequestId.current;
    api.getInventoryStock({ page: 1, limit: 500, itemId: item.id })
      .then((response) => {
        if (editStockRequestId.current !== requestId) return;
        setEditingStockRows(response.data);
        const initMin: Record<string, string> = {};
        response.data.forEach((row) => { initMin[row.id] = String(row.minQuantity); });
        setMinValues(initMin);
      })
      .catch((err) => {
        if (editStockRequestId.current === requestId) {
          setError(err instanceof Error ? err.message : "Failed to load item stock thresholds");
        }
      })
      .finally(() => {
        if (editStockRequestId.current === requestId) setEditingStockLoading(false);
      });
    setActiveTab("stock");
  };

  const handleItemUpdate = async () => {
    if (!editingItemId) return;
    if (!editItemForm.sku.trim() || !editItemForm.name.trim()) {
      setError("SKU and name are required.");
      return;
    }
    setSavingEdit(true);
    try {
      setError(null);
      setMessage(null);
      await api.updateItem(editingItemId, {
        sku: editItemForm.sku.trim(),
        barcode: editItemForm.barcode.trim() || null,
        name: editItemForm.name.trim(),
        description: editItemForm.description.trim() || undefined,
        type: editItemForm.type,
        unit: editItemForm.unit,
        costPrice: editItemForm.costPrice !== "" ? Number(editItemForm.costPrice) : undefined,
        sellingPrice: editItemForm.sellingPrice !== "" ? Number(editItemForm.sellingPrice) : undefined,
        discountPrice: editItemForm.discountPrice !== "" ? Number(editItemForm.discountPrice) : 0,
        categoryId: editItemForm.categoryId || undefined,
        brandId: editItemForm.brandId || undefined,
      });
      // Save any changed min-stock values
      const itemRows = editingStockRows.filter((r) => r.itemId === editingItemId);
      await Promise.all(
        itemRows
          .filter((r) => minValues[r.id] !== undefined && minValues[r.id] !== String(r.minQuantity))
          .map((r) => {
            const minQty = parseInt(minValues[r.id], 10);
            if (!isNaN(minQty) && minQty >= 0) {
              return api.setMinStock({ locationType: r.locationType, locationId: r.locationId, itemId: r.itemId, minQuantity: minQty });
            }
          })
      );
      const itemData = await loadAllItems();
      setItems(itemData);
      setStockRefreshKey((key) => key + 1);
      setMessage(`Item "${editItemForm.name}" updated.`);
      setEditingItemId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update item");
    } finally {
      setSavingEdit(false);
    }
  };

  const handlePrintItemBarcode = async () => {
    if (!editingItemId) return;
    const barcode = editItemForm.barcode.trim();
    if (!barcode) return;
    if (barcode.length > 100) {
      setError("Barcode must be 100 characters or fewer.");
      return;
    }

    try {
      setError(null);
      setMessage(null);
      const currentItem = items.find((item) => item.id === editingItemId);
      let savedItem = currentItem;
      if (currentItem?.barcode?.trim() !== barcode) {
        const updated = await api.updateItem(editingItemId, { barcode });
        savedItem = updated;
        setItems((current) => current.map((item) => item.id === updated.id ? updated : item));
        setStockRefreshKey((key) => key + 1);
        setMessage("Barcode saved to item.");
      }
      if (!savedItem) {
        setError("Could not find the item to print.");
        return;
      }
      setBarcodePrintItem({
        id: savedItem.id,
        name: savedItem.name,
        sku: savedItem.sku,
        barcode,
        quantity: 1,
        sellingPrice: savedItem.sellingPrice ?? 0,
        shopName:
          (warehouseFilter.startsWith("OUTLET:")
            ? outlets.find((outlet) => outlet.id === warehouseFilter.slice("OUTLET:".length))?.name
            : undefined) ??
          session?.user.defaultOutlet?.name ??
          outlets[0]?.name ??
          "Sagara Mobile",
      });
      setBarcodePrintOpen(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save barcode");
    }
  };

  const allLocations = [
    ...warehouses.map((w) => ({ id: w.id, name: w.name, type: "WAREHOUSE" as const })),
    ...outlets.map((o) => ({ id: o.id, name: o.name, type: "OUTLET" as const })),
  ];

  const addBulkLine = () => {
    if (!canSelectRestockItem) {
      setError("Select the destination/location before selecting an item.");
      return;
    }
    if (!addItemId) { setError("Select an item to add."); return; }
    const qty = parseInt(addQty, 10);
    if (!qty || qty <= 0) { setError("Enter a valid quantity."); return; }
    if (restockMode === "adjust" && !addLocId) { setError("Select a location for this item."); return; }
    if (restockMode === "purchase" && addTierMode === "existing" && !addExistingTierId) {
      setError("Select an existing tier."); return;
    }
    if (restockMode === "purchase" && addTierMode === "new" && !addNewTierLabel.trim()) {
      setError("Enter a label for the new tier."); return;
    }
    if (restockMode === "purchase" && addTierMode === "new" && !addNewTierSellingPrice) {
      setError("Enter a selling price for the new tier."); return;
    }
    if (restockMode === "purchase" && (!addDefaultSellingPrice.trim() || !Number.isFinite(Number(addDefaultSellingPrice)) || Number(addDefaultSellingPrice) < 0)) {
      setError("Enter a valid default selling price."); return;
    }
    setError(null);
    setBulkLines((prev) => [
      ...prev,
      {
        id: `${Date.now()}-${lineCounter++}`,
        itemId: addItemId,
        qty: addQty,
        locationId: restockMode === "adjust" ? addLocId : sharedLocationId,
        locationType: restockMode === "adjust" ? addLocType : sharedLocationType,
        note: addNote,
        ...(restockMode === "purchase" && addUnitCost ? { unitCost: addUnitCost } : {}),
        ...(restockMode === "purchase" && addTierMode === "existing" ? {
          tierId: addExistingTierId,
          tierLabel: itemTiers.find((tier) => tier.id === addExistingTierId)?.label,
          tierSellingPrice: itemTiers.find((tier) => tier.id === addExistingTierId)?.sellingPrice.toString(),
        } : {}),
        ...(restockMode === "purchase" ? {
          defaultSellingPrice: addDefaultSellingPrice,
          ...(addTierMode === "new" ? {
            tierLabel: addNewTierLabel,
            tierSellingPrice: addNewTierSellingPrice,
          } : addTierMode === "none" ? {
            tierLabel: "Item default price",
            tierSellingPrice: addDefaultSellingPrice,
          } : {}),
        } : {}),
        ...(restockMode === "purchase" && addTierMode === "new" ? {
          newTierLabel: addNewTierLabel,
          newTierSellingPrice: addNewTierSellingPrice,
          newTierDiscountPrice: addNewTierDiscountPrice || "0",
        } : {}),
      },
    ]);
    setAddItemId(""); setAddItemSearch(""); setAddQty(""); setAddNote("");
    setAddUnitCost(""); setAddDefaultSellingPrice(""); setAddTierMode("none"); setAddExistingTierId("");
    setAddNewTierLabel(""); setAddNewTierSellingPrice(""); setAddNewTierDiscountPrice("");
    setItemTiers([]);
  };

  const removeLine = (id: string) => setBulkLines((prev) => prev.filter((l) => l.id !== id));

  const openNewRestockItem = () => {
    setNewRestockItemError(null);
    setCreateItemForm({
      ...EMPTY_CREATE_ITEM_FORM,
      barcode: addItemSearch.trim(),
      categoryId: categories[0]?.id ?? "",
    });
    setNewRestockItemOpen(true);
  };

  const createRestockItem = async () => {
    const itemCode = createItemForm.sku.trim();
    const barcode = createItemForm.barcode.trim();
    const existing = items.find((item) =>
      (barcode && item.barcode?.toLowerCase() === barcode.toLowerCase()) ||
      (itemCode && item.sku.toLowerCase() === itemCode.toLowerCase()),
    );
    if (existing) {
      setAddItemId(existing.id);
      setAddItemSearch(`${existing.name} (${existing.sku})`);
      setAddDefaultSellingPrice(String(Number(existing.sellingPrice ?? 0)));
      setNewRestockItemOpen(false);
      setNewRestockItemError(null);
      setMessage(`Existing item found: ${existing.name} (${existing.sku}).`);
      return;
    }
    if (!itemCode || !createItemForm.name.trim() || !createItemForm.categoryId) {
      setNewRestockItemError("Item Code/SKU, item name, and category are required.");
      return;
    }
    setCreatingItem(true);
    setNewRestockItemError(null);
    try {
      const created = await api.createItem({
        sku: itemCode,
        barcode: barcode || null,
        name: createItemForm.name.trim(),
        description: createItemForm.description.trim() || undefined,
        type: createItemForm.type,
        unit: createItemForm.unit,
        costPrice: Number(createItemForm.costPrice) || 0,
        sellingPrice: Number(createItemForm.sellingPrice) || 0,
        discountPrice: Number(createItemForm.discountPrice) || 0,
        categoryId: createItemForm.categoryId,
        brandId: createItemForm.brandId || undefined,
      });
      setItems((current) => [created, ...current]);
      setAddItemId(created.id);
      setAddItemSearch(`${created.name} (${created.sku})`);
      setAddDefaultSellingPrice(String(Number(created.sellingPrice ?? 0)));
      setNewRestockItemOpen(false);
      setMessage(`New item ${created.name} created and selected for restocking.`);
    } catch (err) {
      setNewRestockItemError(err instanceof Error ? err.message : "Failed to create item");
    } finally {
      setCreatingItem(false);
    }
  };

  const handleBulkSubmit = async () => {
    if (bulkLines.length === 0) { setError("Add at least one item to the batch."); return; }
    if (restockMode === "purchase" && !sharedLocationId) {
      setError("Select a location."); return;
    }

    setRestocking(true);
    setError(null); setMessage(null);
    let successCount = 0;
    const errors: string[] = [];
    try {
      const purchaseBatchId = restockMode === "purchase" ? crypto.randomUUID() : undefined;
      for (const line of bulkLines) {
        const qty = parseInt(line.qty, 10);
        try {
          if (restockMode === "purchase") {
            await api.purchaseStock({
              warehouseId: sharedLocationId,
              itemId: line.itemId,
              quantity: qty,
              ...(purchaseBatchId ? { batchId: purchaseBatchId } : {}),
              note: line.note || undefined,
              ...(line.unitCost ? { unitCost: parseFloat(line.unitCost) } : {}),
              ...(line.defaultSellingPrice !== undefined ? { defaultSellingPrice: Number(line.defaultSellingPrice) } : {}),
              ...(line.tierId ? { tierId: line.tierId } : {}),
              ...(line.newTierLabel ? {
                newTier: {
                  label: line.newTierLabel,
                  sellingPrice: parseFloat(line.newTierSellingPrice ?? "0"),
                  discountPrice: parseFloat(line.newTierDiscountPrice ?? "0"),
                },
              } : {}),
            });
          } else if (restockMode === "adjust") {
            await api.adjustStock({ locationType: line.locationType, locationId: line.locationId, itemId: line.itemId, newQuantity: qty, note: line.note || undefined });
          }
          successCount++;
        } catch (err) {
          const itemName = items.find((i) => i.id === line.itemId)?.name ?? line.itemId;
          errors.push(`${itemName}: ${err instanceof Error ? err.message : "failed"}`);
        }
      }
      if (successCount > 0) {
        setBulkLines([]);
        setStockRefreshKey((key) => key + 1);
        const destinationType = restockMode === "purchase"
          ? "WAREHOUSE"
          : bulkLines[0].locationType;
        const destinationId = restockMode === "purchase"
          ? sharedLocationId
          : bulkLines[0].locationId;
        if (restockMode === "purchase" && successCount === bulkLines.length && errors.length === 0) {
          const purchasedQuantities = new Map<string, number>();
          for (const line of bulkLines) {
            purchasedQuantities.set(
              line.itemId,
              (purchasedQuantities.get(line.itemId) ?? 0) + parseInt(line.qty, 10),
            );
          }
          sessionStorage.setItem("pos-recent-restock", JSON.stringify({
            warehouseId: sharedLocationId,
            items: Array.from(purchasedQuantities, ([itemId, quantity]) => ({ itemId, quantity })),
          }));
          router.push("/dashboard/transfers");
        } else {
          setWarehouseFilter(`${destinationType}:${destinationId}`);
          setTablePage(1);
          setActiveTab("stock");
          setMessage(
            `Batch complete: ${successCount} item${successCount !== 1 ? "s" : ""} restocked. Showing ${allLocations.find((location) => location.id === destinationId)?.name ?? "destination"} stock.`,
          );
        }
      }
      if (errors.length > 0) {
        setError(errors.join(" · "));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create restock batch.");
    } finally {
      setRestocking(false);
    }
  };

  const addLowStockToBatch = (r: TableRow) => {
    if (r.locationType === "OUTLET") {
      if (!session?.user?.permissions?.includes("transfers:create")) {
        setError("You need transfer creation permission to request stock from another location.");
        return;
      }
      sessionStorage.setItem("pos-open-transfer-create", "true");
      router.push("/dashboard/transfers");
      return;
    }
    setActiveTab("restock");
    setRestockView("batch");
    setRestockMode("purchase");
    setSharedLocationId(r.locationId);
    setSharedLocationType("WAREHOUSE");
    const _item = items.find((i) => i.id === r.itemId);
    setAddItemId(r.itemId);
    setAddItemSearch(_item ? `${_item.name} (${_item.sku})` : "");
    setAddDefaultSellingPrice(String(Number(_item?.sellingPrice ?? 0)));
    setAddQty("");
  };

  const submitSupplierReturn = async () => {
    if (!supplierOutletId || !supplierItemId || Number(supplierQty) <= 0) return;

    setSupplierSubmitting(true);
    setError(null);
    try {
      await api.createSupplierReturn({
        outletId: supplierOutletId,
        itemId: supplierItemId,
        quantity: Number(supplierQty),
        supplierName: supplierName.trim() || undefined,
        note: supplierNote.trim() || undefined,
      });

      setSupplierQty("1");
      setSupplierName("");
      setSupplierNote("");
      setMessage("Item returned to supplier and stock updated.");

      const [warehouseData, outletData] = await Promise.all([
        api.listWarehouses(),
        api.listOutlets(),
      ]);
      setWarehouses(warehouseData);
      setOutlets(outletData);
      setStockRefreshKey((key) => key + 1);
      await loadReturnStockViews();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to return item to supplier");
    } finally {
      setSupplierSubmitting(false);
    }
  };

  const canManageReturnStock = session?.user?.permissions?.includes("returns:update") ?? false;

  if (!session) {
    return (
      <div className="rounded-[28px] border border-line bg-white p-8">
        <h2 className="text-2xl font-bold">Inventory</h2>
        <p className="mt-3 text-sm text-muted">Sign in first to load stock, transfers, and warehouse data.</p>
        <Link href="/login" className="btn-primary mt-5 inline-flex">
          Go to login
        </Link>
      </div>
    );
  }

  return (
    <div className="min-w-0 space-y-5 xl:h-[calc(100vh-6rem)] xl:flex xl:flex-col">
      {loading ? <div className="max-w-56"><LoadingSkeleton variant="text" rows={1} /></div> : null}
      {error ? <p className="text-sm font-medium text-rose-600">{error}</p> : null}
      {message ? <p className="text-sm font-medium text-emerald-700">{message}</p> : null}

      {/* Stats + tabs */}
      <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex flex-wrap gap-3">
          <div className="rounded-[20px] border border-line bg-white px-4 py-3">
            <p className="flex items-center gap-2 text-xs text-muted"><Package className="h-4 w-4" aria-hidden="true" />Total units</p>
            <p className="mt-0.5 text-2xl font-bold">{totalUnits}</p>
          </div>
          <button
            type="button"
            onClick={() => { setLowStockOnly((v) => !v); setActiveTab("stock"); }}
            className={`rounded-[20px] border px-4 py-3 text-left transition ${
              lowStockOnly
                ? "border-rose-200 bg-rose-50"
                : "border-line bg-white hover:border-rose-200 hover:bg-rose-50/40"
            }`}
          >
            <p className="flex items-center gap-2 text-xs text-muted"><AlertTriangle className="h-4 w-4" aria-hidden="true" />Critical lines</p>
            <p className={`mt-0.5 text-2xl font-bold ${lowStockCount > 0 ? "text-rose-600" : ""}`}>{lowStockCount}</p>
          </button>
        </div>

        <div className="flex w-full max-w-full flex-wrap gap-1 rounded-2xl border border-line bg-surface p-1 xl:w-auto xl:shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab("return-stock")}
            className={`rounded-xl px-5 py-2 text-sm font-semibold transition ${activeTab === "return-stock" ? "bg-white shadow-sm text-ink" : "text-muted hover:text-ink"}`}
          >
            <span className="inline-flex items-center gap-2"><RotateCcw className="h-4 w-4" aria-hidden="true" />Return Stock</span> {returnStockRows.length > 0 && <span className="ml-1 rounded-full bg-brand/10 px-1.5 py-0.5 text-xs text-brand">{returnStockRows.length}</span>}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("stock")}
            className={`rounded-xl px-5 py-2 text-sm font-semibold transition ${activeTab === "stock" ? "bg-white shadow-sm text-ink" : "text-muted hover:text-ink"}`}
          >
            <span className="inline-flex items-center gap-2"><Package className="h-4 w-4" aria-hidden="true" />Stock</span> {stockTotal > 0 && <span className="ml-1 rounded-full bg-brand/10 px-1.5 py-0.5 text-xs text-brand">{stockTotal}</span>}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("services")}
            className={`rounded-xl px-5 py-2 text-sm font-semibold transition ${activeTab === "services" ? "bg-white shadow-sm text-ink" : "text-muted hover:text-ink"}`}
          >
            <span className="inline-flex items-center gap-2"><Wrench className="h-4 w-4" aria-hidden="true" />Services</span> {items.filter((item) => item.type === "SERVICE").length > 0 && <span className="ml-1 rounded-full bg-brand/10 px-1.5 py-0.5 text-xs text-brand">{items.filter((item) => item.type === "SERVICE").length}</span>}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("category")}
            className={`rounded-xl px-5 py-2 text-sm font-semibold transition ${activeTab === "category" ? "bg-white shadow-sm text-ink" : "text-muted hover:text-ink"}`}
          >
            <span className="inline-flex items-center gap-2"><Tags className="h-4 w-4" aria-hidden="true" />Category</span> {categories.length > 0 && <span className="ml-1 rounded-full bg-brand/10 px-1.5 py-0.5 text-xs text-brand">{categories.length}</span>}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("brand")}
            className={`rounded-xl px-5 py-2 text-sm font-semibold transition ${activeTab === "brand" ? "bg-white shadow-sm text-ink" : "text-muted hover:text-ink"}`}
          >
            <span className="inline-flex items-center gap-2"><Award className="h-4 w-4" aria-hidden="true" />Brand</span> {brands.length > 0 && <span className="ml-1 rounded-full bg-brand/10 px-1.5 py-0.5 text-xs text-brand">{brands.length}</span>}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("restock")}
            className={`rounded-xl px-5 py-2 text-sm font-semibold transition ${activeTab === "restock" ? "bg-white shadow-sm text-ink" : "text-muted hover:text-ink"}`}
          >
            <span className="inline-flex items-center gap-2"><PackagePlus className="h-4 w-4" aria-hidden="true" />Restock</span>
          </button>
        </div>
      </div>

      {/* Tab: Return Stock */}
      {activeTab === "return-stock" && (
        <div className="xl:flex-1 xl:flex xl:flex-col xl:min-h-0">
          <div className="grid min-w-0 grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)] xl:flex-1 xl:min-h-0 xl:items-stretch">
            <div className="min-w-0 space-y-5 xl:overflow-y-auto">
              <div className="rounded-[28px] border border-line bg-white p-5">
                <p className="font-mono text-xs uppercase tracking-[0.18em] text-muted">Return stock</p>
                <h3 className="mt-1 flex items-center gap-2 text-xl font-bold"><RotateCcw className="h-5 w-5 text-brand" aria-hidden="true" />Shop-wise remaining return stock</h3>
                <div className="mt-4 overflow-hidden rounded-[20px] border border-line">
                  {returnStockLoading ? (
                    <div className="p-6"><LoadingSkeleton variant="table" rows={4} /></div>
                  ) : returnStockRows.length === 0 ? (
                    <p className="p-6 text-sm text-muted">No return stock records found.</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="min-w-full divide-y divide-line text-sm">
                        <thead className="bg-surface text-left text-muted">
                          <tr>
                            <th className="px-4 py-3 font-medium">Outlet</th>
                            <th className="px-4 py-3 font-medium">Item</th>
                            <th className="px-4 py-3 font-medium">Returned In</th>
                            <th className="px-4 py-3 font-medium">To Supplier</th>
                            <th className="px-4 py-3 font-medium">Remaining</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-line bg-white">
                          {returnStockRows.map((row) => (
                            <tr key={`${row.outletId}:${row.item.id}`}>
                              <td className="px-4 py-3">{row.outletName}</td>
                              <td className="px-4 py-3">
                                <p className="font-medium text-ink">{row.item.name}</p>
                                <p className="font-mono text-xs text-muted">{row.item.sku}</p>
                              </td>
                              <td className="px-4 py-3">{row.returnedInQty}</td>
                              <td className="px-4 py-3">{row.returnedToSupplierQty}</td>
                              <td className="px-4 py-3 font-semibold text-brand">{row.remainingReturnQty}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>

              <div className="rounded-[28px] border border-line bg-white p-5">
                <p className="font-mono text-xs uppercase tracking-[0.18em] text-muted">Supplier returns</p>
                <h3 className="mt-1 flex items-center gap-2 text-xl font-bold"><Package className="h-5 w-5 text-brand" aria-hidden="true" />Items returned to supplier</h3>
                <div className="mt-4 overflow-hidden rounded-[20px] border border-line">
                  {returnStockLoading ? (
                    <div className="p-6"><LoadingSkeleton variant="table" rows={4} /></div>
                  ) : supplierReturns.length === 0 ? (
                    <p className="p-6 text-sm text-muted">No supplier returns recorded yet.</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="min-w-full divide-y divide-line text-sm">
                        <thead className="bg-surface text-left text-muted">
                          <tr>
                            <th className="px-4 py-3 font-medium">Date</th>
                            <th className="px-4 py-3 font-medium">Outlet</th>
                            <th className="px-4 py-3 font-medium">Item</th>
                            <th className="px-4 py-3 font-medium">Qty</th>
                            <th className="px-4 py-3 font-medium">Supplier</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-line bg-white">
                          {supplierReturns.map((row) => (
                            <tr key={row.id}>
                              <td className="px-4 py-3 text-xs text-muted">{new Date(row.createdAt).toLocaleDateString("en-GB")}</td>
                              <td className="px-4 py-3">{row.outlet?.name ?? "-"}</td>
                              <td className="px-4 py-3">
                                <p className="font-medium text-ink">{row.item.name}</p>
                                <p className="font-mono text-xs text-muted">{row.item.sku}</p>
                              </td>
                              <td className="px-4 py-3 font-semibold">{row.quantity}</td>
                              <td className="px-4 py-3">{row.supplierName ?? "Unknown"}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>

              {returnStockError && (
                <p className="text-sm font-medium text-rose-600">{returnStockError}</p>
              )}
            </div>

            <div className="rounded-[28px] border border-line bg-white p-5 xl:overflow-y-auto">
              <p className="font-mono text-xs uppercase tracking-[0.18em] text-muted">Supplier actions</p>
              <h3 className="mt-1 flex items-center gap-2 text-xl font-bold"><RotateCcw className="h-5 w-5 text-brand" aria-hidden="true" />Return item to supplier</h3>
              {canManageReturnStock ? (
                <div className="mt-5 space-y-3">
                  <select
                    value={supplierOutletId}
                    onChange={(e) => setSupplierOutletId(e.target.value)}
                    className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm outline-none"
                  >
                    {outlets.map((o) => (
                      <option key={o.id} value={o.id}>{o.name}</option>
                    ))}
                  </select>
                  <select
                    value={supplierItemId}
                    onChange={(e) => setSupplierItemId(e.target.value)}
                    className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm outline-none"
                  >
                    {items.filter((item) => item.type !== "SERVICE").map((item) => (
                      <option key={item.id} value={item.id}>{item.name} ({item.sku})</option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={1}
                    value={supplierQty}
                    onChange={(e) => setSupplierQty(e.target.value)}
                    placeholder="Quantity"
                    className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm outline-none"
                  />
                  <input
                    value={supplierName}
                    onChange={(e) => setSupplierName(e.target.value)}
                    placeholder="Supplier name (optional)"
                    className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm outline-none"
                  />
                  <textarea
                    value={supplierNote}
                    onChange={(e) => setSupplierNote(e.target.value)}
                    rows={3}
                    placeholder="Note (optional)"
                    className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm outline-none"
                  />
                  <button
                    type="button"
                    onClick={submitSupplierReturn}
                    disabled={supplierSubmitting || !supplierOutletId || !supplierItemId || Number(supplierQty) <= 0}
                    className="btn-primary w-full disabled:opacity-50"
                  >
                    <span className="inline-flex items-center justify-center gap-2">{supplierSubmitting ? null : <RotateCcw className="h-4 w-4" aria-hidden="true" />}{supplierSubmitting ? "Saving..." : "Return to supplier"}</span>
                  </button>
                </div>
              ) : (
                <p className="mt-4 text-sm text-muted">You do not have permission to post supplier returns.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Tab: Stock */}
      {activeTab === "stock" && (
        <div className="xl:flex-1 xl:flex xl:flex-col xl:min-h-0">
          <div className="grid min-w-0 grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)] xl:flex-1 xl:min-h-0 xl:items-stretch">
            <div className="rounded-[28px] border border-line bg-white p-5 xl:flex xl:flex-col xl:min-h-0">
              <div className="flex flex-col gap-3 2xl:flex-row 2xl:items-center 2xl:justify-between xl:shrink-0">
                <div>
                  <p className="font-mono text-xs uppercase tracking-[0.18em] text-muted">Stock table</p>
                  <h3 className="mt-1 flex items-center gap-2 text-xl font-bold"><Package className="h-5 w-5 text-brand" aria-hidden="true" />Live stock snapshot</h3>
                </div>
                <div className="flex flex-col gap-3 2xl:flex-row">
                  <div className="relative w-full md:w-72">
                    <input ref={stockSearchInputRef} value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search SKU, item, category, location, or scan barcode" className="w-full rounded-2xl border border-line bg-surface py-2.5 pl-10 pr-11 text-sm outline-none ring-brand/30 transition focus:ring" />
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden="true" />
                    <div className="absolute right-1.5 top-1/2 -translate-y-1/2">
                      <BarcodeIconButton onClick={() => { setCameraScannerTarget("stock"); setCameraScannerOpen(true); }} label="Scan stock barcode" />
                    </div>
                  </div>
                  <select value={warehouseFilter} onChange={(event) => setWarehouseFilter(event.target.value)} className="rounded-2xl border border-line bg-surface px-4 py-2.5 text-sm outline-none">
                    <option value="ALL">All locations</option>
                    {warehouses.map((location) => <option key={`WAREHOUSE-${location.id}`} value={`WAREHOUSE:${location.id}`}>{location.name}</option>)}
                    {outlets.map((location) => <option key={`OUTLET-${location.id}`} value={`OUTLET:${location.id}`}>{location.name}</option>)}
                  </select>
                  <button
                    type="button"
                    onClick={() => setLowStockOnly((v) => !v)}
                    className={`rounded-2xl border px-4 py-2.5 text-sm font-semibold transition whitespace-nowrap ${
                      lowStockOnly
                        ? "border-rose-200 bg-rose-50 text-rose-700"
                        : "border-line bg-surface text-muted hover:text-ink"
                    }`}
                  >
                    {lowStockOnly ? `Low stock (${lowStockCount})` : "Low stock"}
                  </button>
                </div>
              </div>

              {stockError && <p className="mt-3 text-sm font-medium text-rose-600">{stockError}</p>}

              <div className="mt-5 xl:flex-1 xl:min-h-0 overflow-hidden rounded-[24px] border border-line">
                <div className="overflow-x-auto xl:h-full xl:overflow-y-auto">
                  <table className="min-w-full divide-y divide-line text-sm">
                    <thead className="bg-surface text-left text-muted">
                      <tr>
                        <th className="px-4 py-3 font-medium">Item Code / Barcode / Item</th>
                        <th className="px-4 py-3 font-medium">Location</th>
                        <th className="px-4 py-3 font-medium">Type</th>
                        <th className="px-4 py-3 font-medium">Qty</th>
                        <th className="px-4 py-3 font-medium">Min</th>
                        <th className="w-36 px-4 py-3 font-medium">Status</th>
                        <th className="px-4 py-3 font-medium"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line bg-white">
                      {loading || stockLoading ? (
                        <tr>
                          <td colSpan={7} className="px-4 py-10 text-center text-sm text-muted">
                            <LoadingSkeleton variant="table" rows={5} />
                          </td>
                        </tr>
                      ) : pagedRows.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="px-4 py-10 text-center text-sm text-muted">
                            No stock items found.
                          </td>
                        </tr>
                      ) : pagedRows.map((row) => {
                        const outOfStock = row.quantity <= 0;
                        const lowStock = row.quantity > 0 && row.quantity <= row.minQuantity;
                        return (
                          <tr key={`${row.locationType}-${row.id}`}>
                            <td className="px-4 py-3">
                              <div>
                                <p className="font-semibold text-ink">{row.name}</p>
                                <p className="mt-1 font-mono text-xs uppercase tracking-[0.14em] text-muted">
                                  Item Code: {row.sku}{row.barcode ? ` • Barcode: ${row.barcode}` : ""} • {row.category}
                                </p>
                              </div>
                            </td>
                            <td className="px-4 py-3 text-muted">{row.locationName}</td>
                            <td className="px-4 py-3 text-muted">
                              {row.locationType === "OUTLET" ? "Store / Outlet" : "Warehouse"}
                            </td>
                            <td className="px-4 py-3 font-semibold text-ink">{row.quantity}</td>
                            <td className="px-4 py-3 text-muted">{row.minQuantity}</td>
                            <td className="w-36 whitespace-nowrap px-4 py-3">
                              <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold leading-none ${outOfStock ? "bg-rose-100 text-rose-700" : lowStock ? "bg-amber-100 text-amber-700" : "bg-emerald-100 text-emerald-700"}`}>
                                {outOfStock ? "Out of stock" : lowStock ? "Low stock" : "In stock"}
                              </span>
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    const item = items.find((i) => i.id === row.itemId);
                                    if (item) openEditItem(item);
                                  }}
                                  className="rounded-lg border border-line bg-surface px-2.5 py-1 text-xs font-medium text-muted transition hover:border-brand hover:text-brand"
                                >
                                  Edit
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="mt-4 xl:shrink-0 flex flex-wrap items-center justify-between gap-3 text-sm text-muted">
                <div className="flex flex-wrap gap-3">
                  <span className="rounded-full bg-surface px-3 py-2">Visible units: {totalUnits}</span>
                  <span className="rounded-full bg-surface px-3 py-2">Critical lines: {lowStockCount}</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setTablePage((p) => Math.max(1, p - 1))}
                    disabled={tablePage === 1}
                    className="rounded-xl border border-line bg-surface px-3 py-1.5 text-xs font-medium transition hover:bg-line disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    ← Prev
                  </button>
                  <span className="text-xs">
                    Page {tablePage} / {totalPages}
                  </span>
                  <button
                    type="button"
                    onClick={() => setTablePage((p) => Math.min(totalPages, p + 1))}
                    disabled={tablePage === totalPages}
                    className="rounded-xl border border-line bg-surface px-3 py-1.5 text-xs font-medium transition hover:bg-line disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Next →
                  </button>
                </div>
              </div>
            </div>

            <div className="rounded-[28px] border border-line bg-white p-5 xl:overflow-y-auto">
              {editingItemId ? (
                <>
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="font-mono text-xs uppercase tracking-[0.18em] text-muted">Item catalog</p>
                      <h3 className="mt-1 flex items-center gap-2 text-xl font-bold"><Pencil className="h-5 w-5 text-brand" aria-hidden="true" />Edit item</h3>
                    </div>
                    <button type="button" onClick={() => setEditingItemId(null)}
                      className="text-xs text-muted hover:text-ink transition">
                      ✕ Cancel
                    </button>
                  </div>
                  <div className="mt-5 space-y-3">
                    <div>
                      <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">Item Code / SKU</p>
                      <input value={editItemForm.sku}
                        onChange={(e) => setEditItemForm((f) => ({ ...f, sku: e.target.value }))}
                        placeholder="SKU"
                        className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm outline-none" />
                    </div>
                    <div>
                      <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">Barcode</p>
                      <div className="flex gap-2">
                        <div className="relative min-w-0 flex-1">
                          <input value={editItemForm.barcode}
                            onChange={(e) => setEditItemForm((f) => ({ ...f, barcode: e.target.value }))}
                            placeholder="Barcode"
                            maxLength={100}
                            className="w-full rounded-xl border border-line bg-surface py-2.5 pl-3 pr-11 text-sm outline-none" />
                          <div className="absolute right-1.5 top-1/2 -translate-y-1/2">
                            <BarcodeIconButton onClick={() => { setCameraScannerTarget("edit-barcode"); setCameraScannerOpen(true); }} label="Scan item barcode" />
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setEditItemForm((current) => ({ ...current, barcode: generateInternalEan13() }))}
                          disabled={Boolean(editItemForm.barcode.trim())}
                          className="whitespace-nowrap rounded-xl border border-line bg-white px-3 py-2 text-xs font-semibold text-ink transition hover:border-brand hover:text-brand disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:border-line disabled:hover:text-ink"
                        >
                          Generate
                        </button>
                      </div>
                      {!editItemForm.barcode.trim() ? (
                        <p className="mt-1 text-xs text-muted">Generate or enter a barcode to enable printing.</p>
                      ) : null}
                    </div>
                    <div>
                      <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">Item name</p>
                      <input value={editItemForm.name}
                        onChange={(e) => {
                          const name = e.target.value;
                          setEditItemForm((current) => ({
                            ...current,
                            name,
                            categoryId: current.categoryId || inferCategoryId(name, categories),
                          }));
                        }}
                        placeholder="Item name"
                        className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm outline-none" />
                    </div>
                    <textarea value={editItemForm.description}
                      onChange={(e) => setEditItemForm((f) => ({ ...f, description: e.target.value }))}
                      placeholder="Description (optional)"
                      className="min-h-20 w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm outline-none" />
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="block">
                        <span className="mb-1 block text-xs text-muted">Type</span>
                        <select value={editItemForm.type}
                          onChange={(e) => setEditItemForm((f) => ({ ...f, type: e.target.value as ItemType }))}
                          className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm outline-none">
                          {ITEM_TYPES.map((t) => (
                            <option
                              key={t}
                              value={t}
                              disabled={(editItemForm.type === "SERVICE") !== (t === "SERVICE")}
                            >
                              {t}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="block">
                        <span className="mb-1 block text-xs text-muted">Unit</span>
                        <select value={editItemForm.unit}
                          onChange={(e) => setEditItemForm((f) => ({ ...f, unit: e.target.value as UnitType }))}
                          className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm outline-none">
                          {UNIT_TYPES.map((u) => <option key={u} value={u}>{u}</option>)}
                        </select>
                      </label>
                    </div>
                    {editItemForm.type === "SERVICE" && (
                      <p className="text-xs text-muted">Service items do not use inventory stock or price tiers.</p>
                    )}
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="block">
                        <span className="mb-1 block text-xs text-muted">Category</span>
                        <select value={editItemForm.categoryId}
                          onChange={(e) => setEditItemForm((f) => ({ ...f, categoryId: e.target.value }))}
                          className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm outline-none">
                          <option value="">No category</option>
                          {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                        </select>
                      </label>
                      <label className="block">
                        <span className="mb-1 block text-xs text-muted">Brand</span>
                        <select value={editItemForm.brandId}
                          onChange={(e) => setEditItemForm((f) => ({ ...f, brandId: e.target.value }))}
                          className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm outline-none">
                          <option value="">No brand</option>
                          {brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                        </select>
                      </label>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">Cost price</p>
                        <input value={editItemForm.costPrice}
                          onChange={(e) => setEditItemForm((f) => ({ ...f, costPrice: e.target.value }))}
                          placeholder="0.00" inputMode="decimal"
                          className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm outline-none" />
                      </div>
                      <div>
                        <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">Selling price</p>
                        <input value={editItemForm.sellingPrice}
                          onChange={(e) => setEditItemForm((f) => ({ ...f, sellingPrice: e.target.value }))}
                          placeholder="0.00" inputMode="decimal"
                          className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm outline-none" />
                      </div>
                    </div>
                    <div>
                      <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">Discount price</p>
                      <input value={editItemForm.discountPrice}
                        onChange={(e) => setEditItemForm((f) => ({ ...f, discountPrice: e.target.value }))}
                        placeholder="0.00" inputMode="decimal"
                        className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm outline-none" />
                    </div>
                    {/* Min stock thresholds per location */}
                    {(() => {
                      const itemRows = editingStockRows.filter((r) => r.itemId === editingItemId);
                      if (editingStockLoading) {
                        return <p className="text-xs text-muted">Loading stock thresholds...</p>;
                      }
                      if (editItemForm.type === "SERVICE" || itemRows.length === 0) return null;
                      return (
                        <div className="rounded-xl border border-line bg-surface p-3">
                          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Min stock by location</p>
                          <div className="space-y-2">
                            {itemRows.map((r) => (
                              <div key={r.id} className="flex items-center gap-2">
                                <div className="min-w-0 flex-1">
                                  <p className="truncate text-xs font-medium text-ink">{r.locationName}</p>
                                  <p className="text-xs text-muted">{r.locationType} · stock: {r.quantity}</p>
                                </div>
                                <input
                                  type="number" min="0"
                                  value={minValues[r.id] ?? r.minQuantity}
                                  onChange={(e) => setMinValues((v) => ({ ...v, [r.id]: e.target.value }))}
                                  className="w-16 shrink-0 rounded-lg border border-line bg-white px-2 py-1 text-xs font-semibold outline-none focus:border-brand"
                                />
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })()}
                    {editItemForm.type !== "SERVICE" && (
                      <div className="rounded-xl border border-line bg-surface p-3">
                      <div className="flex items-center justify-between mb-2">
                        <p className="text-xs font-semibold uppercase tracking-wide text-muted">Price Tiers</p>
                        <div className="flex items-center gap-2">
                          <button type="button" onClick={() => setShowAllTiers((v) => !v)} className="text-xs text-muted hover:text-ink transition">
                            {showAllTiers ? "Active only" : "Show all"}
                          </button>
                          <button type="button" onClick={() => { setShowNewTierForm(true); setEditingTierId(null); }} className="text-xs text-brand hover:underline">+ Add tier</button>
                        </div>
                      </div>
                      {tiersLoading ? (
                        <LoadingSkeleton variant="list" rows={2} className="max-w-xs" />
                      ) : (
                        <>
                          {(() => {
                            const displayTiers = showAllTiers ? editItemTiers : editItemTiers.filter((t) => t.isActive);
                            if (displayTiers.length === 0) return <p className="text-xs text-muted">No {showAllTiers ? "" : "active "}price tiers.</p>;
                            return (
                              <div className="space-y-2">
                                {displayTiers.map((tier) => (
                                  <div key={tier.id} className={`rounded-lg border p-2 text-xs ${tier.isActive ? "border-line bg-white" : "border-dashed border-gray-300 bg-gray-50 opacity-60"}`}>
                                    {editingTierId === tier.id ? (
                                      <div className="space-y-1.5">
                                        <input value={editTierForm.label} onChange={(e) => setEditTierForm((f) => ({ ...f, label: e.target.value }))} placeholder="Label" className="w-full rounded border border-line px-2 py-1 text-xs outline-none" />
                                        <div className="flex gap-1.5">
                                          <input type="number" value={editTierForm.sellingPrice} onChange={(e) => setEditTierForm((f) => ({ ...f, sellingPrice: e.target.value }))} placeholder="Selling price" className="flex-1 rounded border border-line px-2 py-1 text-xs outline-none" />
                                          <input type="number" value={editTierForm.discountPrice} onChange={(e) => setEditTierForm((f) => ({ ...f, discountPrice: e.target.value }))} placeholder="Discount price" className="flex-1 rounded border border-line px-2 py-1 text-xs outline-none" />
                                        </div>
                                        <input value={editTierForm.note} onChange={(e) => setEditTierForm((f) => ({ ...f, note: e.target.value }))} placeholder="Note (optional)" className="w-full rounded border border-line px-2 py-1 text-xs outline-none" />
                                        <div className="flex gap-1.5">
                                          <button type="button" disabled={savingTier} onClick={async () => {
                                            setSavingTier(true);
                                            try {
                                              await api.updatePriceTier(tier.id, { label: editTierForm.label, sellingPrice: Number(editTierForm.sellingPrice), discountPrice: Number(editTierForm.discountPrice), note: editTierForm.note || undefined });
                                              const tiers = await api.listPriceTiers(editingItemId!, true);
                                              setEditItemTiers(tiers);
                                              setEditingTierId(null);
                                            } catch (err) { setError(err instanceof Error ? err.message : "Failed to update tier"); }
                                            finally { setSavingTier(false); }
                                          }} className="flex-1 rounded bg-brand px-2 py-1 text-xs font-semibold text-white disabled:opacity-50">{savingTier ? "Saving…" : "Save"}</button>
                                          <button type="button" onClick={() => setEditingTierId(null)} className="flex-1 rounded border border-line px-2 py-1 text-xs">Cancel</button>
                                        </div>
                                      </div>
                                    ) : (
                                      <div className="flex items-center justify-between gap-2">
                                        <div>
                                          <p className="font-semibold">{tier.label}</p>
                                          <p className="text-muted">Rs.{Number(tier.sellingPrice).toFixed(2)} · {tier.quantity} in stock{!tier.isActive ? " · archived" : ""}</p>
                                        </div>
                                        <div className="flex items-center gap-1 shrink-0">
                                          <button type="button" onClick={() => { setEditingTierId(tier.id); setEditTierForm({ label: tier.label, sellingPrice: String(tier.sellingPrice), discountPrice: String(tier.discountPrice), note: tier.note ?? "" }); }} className="rounded px-1.5 py-0.5 text-xs text-muted hover:text-ink transition">Edit</button>
                                          {tier.isActive && (
                                            <button type="button" onClick={async () => {
                                              if (!confirm(`Archive tier "${tier.label}"?`)) return;
                                              try {
                                                await api.archivePriceTier(tier.id);
                                                const tiers = await api.listPriceTiers(editingItemId!, true);
                                                setEditItemTiers(tiers);
                                              } catch (err) { setError(err instanceof Error ? err.message : "Failed to archive tier"); }
                                            }} className="rounded px-1.5 py-0.5 text-xs text-rose-600 hover:bg-rose-50 transition">Archive</button>
                                          )}
                                        </div>
                                      </div>
                                    )}
                                  </div>
                                ))}
                              </div>
                            );
                          })()}
                          {showNewTierForm && (
                            <div className="mt-2 space-y-1.5 rounded-lg border border-brand/30 bg-brand/5 p-2">
                              <p className="text-xs font-semibold text-brand">New Tier</p>
                              <input value={newTierForm.label} onChange={(e) => setNewTierForm((f) => ({ ...f, label: e.target.value }))} placeholder="Label (e.g. Batch Jan 2026)" className="w-full rounded border border-line px-2 py-1 text-xs outline-none" />
                              <div className="flex gap-1.5">
                                <input type="number" value={newTierForm.costPrice} onChange={(e) => setNewTierForm((f) => ({ ...f, costPrice: e.target.value }))} placeholder="Cost price" className="flex-1 rounded border border-line px-2 py-1 text-xs outline-none" />
                                <input type="number" value={newTierForm.sellingPrice} onChange={(e) => setNewTierForm((f) => ({ ...f, sellingPrice: e.target.value }))} placeholder="Selling price" className="flex-1 rounded border border-line px-2 py-1 text-xs outline-none" />
                                <input type="number" value={newTierForm.discountPrice} onChange={(e) => setNewTierForm((f) => ({ ...f, discountPrice: e.target.value }))} placeholder="Discount price" className="flex-1 rounded border border-line px-2 py-1 text-xs outline-none" />
                              </div>
                              <div className="flex gap-1.5">
                                <input type="number" value={newTierForm.quantity} onChange={(e) => setNewTierForm((f) => ({ ...f, quantity: e.target.value }))} placeholder="Initial qty (0)" className="flex-1 rounded border border-line px-2 py-1 text-xs outline-none" />
                                <input value={newTierForm.note} onChange={(e) => setNewTierForm((f) => ({ ...f, note: e.target.value }))} placeholder="Note (optional)" className="flex-1 rounded border border-line px-2 py-1 text-xs outline-none" />
                              </div>
                              <div className="flex gap-1.5">
                                <button type="button" disabled={savingTier} onClick={async () => {
                                  if (!newTierForm.label.trim() || !newTierForm.sellingPrice) { setError("Label and selling price are required."); return; }
                                  setSavingTier(true);
                                  try {
                                    await api.createPriceTier(editingItemId!, { label: newTierForm.label, costPrice: Number(newTierForm.costPrice) || 0, sellingPrice: Number(newTierForm.sellingPrice), discountPrice: Number(newTierForm.discountPrice) || 0, quantity: Number(newTierForm.quantity) || 0, note: newTierForm.note || undefined });
                                    const tiers = await api.listPriceTiers(editingItemId!, true);
                                    setEditItemTiers(tiers);
                                    setShowNewTierForm(false);
                                    setNewTierForm({ label: "", costPrice: "", sellingPrice: "", discountPrice: "", quantity: "", note: "" });
                                  } catch (err) { setError(err instanceof Error ? err.message : "Failed to create tier"); }
                                  finally { setSavingTier(false); }
                                }} className="flex-1 rounded bg-brand px-2 py-1 text-xs font-semibold text-white disabled:opacity-50">{savingTier ? "Saving…" : "Create tier"}</button>
                                <button type="button" onClick={() => setShowNewTierForm(false)} className="flex-1 rounded border border-line px-2 py-1 text-xs">Cancel</button>
                              </div>
                            </div>
                          )}
                        </>
                      )}
                    </div>
                    )}

                    <button type="button" onClick={handleItemUpdate} disabled={savingEdit || editingStockLoading}
                      className="btn-primary w-full disabled:cursor-not-allowed disabled:bg-muted">
                      {savingEdit ? "Saving…" : editingStockLoading ? "Loading stock…" : "Save changes"}
                    </button>
                    <button
                      type="button"
                      onClick={handlePrintItemBarcode}
                      disabled={!editItemForm.barcode.trim() || savingEdit}
                      className="btn-secondary inline-flex w-full items-center justify-center gap-2 disabled:cursor-not-allowed disabled:opacity-50"
                      title={!editItemForm.barcode.trim() ? "Add or generate a barcode before printing" : "Print item barcode"}
                    >
                      <Printer className="h-4 w-4" aria-hidden="true" />
                      Print barcode
                    </button>
                    <button type="button" onClick={() => setEditingItemId(null)}
                      className="btn-secondary w-full">
                      Cancel
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <p className="font-mono text-xs uppercase tracking-[0.18em] text-muted">Item catalog</p>
                  <h3 className="mt-1 flex items-center gap-2 text-xl font-bold"><PackagePlus className="h-5 w-5 text-brand" aria-hidden="true" />Add item to system</h3>
                  <div className="mt-5 space-y-3">
                    <div>
                      <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">Item Code / SKU</p>
                      <input
                        value={createItemForm.sku}
                        onChange={(event) =>
                          setCreateItemForm((current) => ({ ...current, sku: event.target.value }))
                        }
                        placeholder="SKU"
                        className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm outline-none"
                      />
                    </div>
                    <div>
                      <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">Barcode</p>
                      <div className="relative">
                        <input
                          value={createItemForm.barcode}
                          onChange={(event) =>
                            setCreateItemForm((current) => ({ ...current, barcode: event.target.value }))
                          }
                          placeholder="Barcode"
                          className="w-full rounded-xl border border-line bg-surface py-2.5 pl-3 pr-11 text-sm outline-none"
                        />
                        <div className="absolute right-1.5 top-1/2 -translate-y-1/2">
                          <BarcodeIconButton onClick={() => { setCameraScannerTarget("create-barcode"); setCameraScannerOpen(true); }} label="Scan item barcode" />
                        </div>
                      </div>
                    </div>
                    <div>
                      <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">Item name</p>
                      <input
                        value={createItemForm.name}
                        onChange={(event) => {
                          const name = event.target.value;
                          setCreateItemForm((current) => ({
                            ...current,
                            name,
                            categoryId: inferCategoryId(name, categories) || current.categoryId,
                          }));
                        }}
                        placeholder="Item name"
                        className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm outline-none"
                      />
                    </div>
                    <textarea
                      value={createItemForm.description}
                      onChange={(event) =>
                        setCreateItemForm((current) => ({ ...current, description: event.target.value }))
                      }
                      placeholder="Description (optional)"
                      className="min-h-20 w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm outline-none"
                    />
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="block">
                        <span className="mb-1 block text-xs text-muted">Type</span>
                        <select
                          value={createItemForm.type}
                          onChange={(event) =>
                            setCreateItemForm((current) => ({
                              ...current,
                              type: event.target.value as ItemType,
                            }))
                          }
                          className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm outline-none"
                        >
                          {ITEM_TYPES.map((type) => (
                            <option key={type} value={type}>
                              {type}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="block">
                        <span className="mb-1 block text-xs text-muted">Unit</span>
                        <select
                          value={createItemForm.unit}
                          onChange={(event) =>
                            setCreateItemForm((current) => ({
                              ...current,
                              unit: event.target.value as UnitType,
                            }))
                          }
                          className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm outline-none"
                        >
                          {UNIT_TYPES.map((unit) => (
                            <option key={unit} value={unit}>
                              {unit}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                    {createItemForm.type === "SERVICE" && (
                      <p className="text-xs text-muted">Service items are sold in POS without stock tracking.</p>
                    )}
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="block">
                        <span className="mb-1 block text-xs text-muted">Category</span>
                        <select
                          value={createItemForm.categoryId}
                          onChange={(event) =>
                            setCreateItemForm((current) => ({ ...current, categoryId: event.target.value }))
                          }
                          className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm outline-none"
                        >
                          {categories.map((category) => (
                            <option key={category.id} value={category.id}>
                              {category.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="block">
                        <span className="mb-1 block text-xs text-muted">Brand</span>
                        <select
                          value={createItemForm.brandId}
                          onChange={(event) =>
                            setCreateItemForm((current) => ({ ...current, brandId: event.target.value }))
                          }
                          className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm outline-none"
                        >
                          <option value="">No brand</option>
                          {brands.map((brand) => (
                            <option key={brand.id} value={brand.id}>
                              {brand.name}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">Cost price</p>
                        <input
                          value={createItemForm.costPrice}
                          onChange={(event) =>
                            setCreateItemForm((current) => ({ ...current, costPrice: event.target.value }))
                          }
                          placeholder="0.00"
                          inputMode="decimal"
                          className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm outline-none"
                        />
                      </div>
                      <div>
                        <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">Selling price</p>
                        <input
                          value={createItemForm.sellingPrice}
                          onChange={(event) =>
                            setCreateItemForm((current) => ({ ...current, sellingPrice: event.target.value }))
                          }
                          placeholder="0.00"
                          inputMode="decimal"
                          className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm outline-none"
                        />
                      </div>
                    </div>
                    <div>
                      <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">Discount price</p>
                      <input
                        value={createItemForm.discountPrice}
                        onChange={(event) =>
                          setCreateItemForm((current) => ({ ...current, discountPrice: event.target.value }))
                        }
                        placeholder="0.00"
                        inputMode="decimal"
                        className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm outline-none"
                      />
                    </div>
                    {/* Min stock by location */}
                    {createItemForm.type !== "SERVICE" && allLocations.length > 0 && (
                      <div className="rounded-xl border border-line bg-surface p-3">
                        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Min stock by location <span className="normal-case font-normal">(optional)</span></p>
                        <div className="space-y-2">
                          {allLocations.map((l) => (
                            <div key={l.id} className="flex items-center gap-2">
                              <p className="flex-1 truncate text-xs font-medium text-ink">
                                {l.type === "WAREHOUSE" ? <Warehouse className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" /> : <Store className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />}
                                {l.name}
                              </p>
                              <input
                                type="number" min="0"
                                value={createMinValues[l.id] ?? ""}
                                onChange={(e) => setCreateMinValues((v) => ({ ...v, [l.id]: e.target.value }))}
                                placeholder="Min qty"
                                className="w-20 shrink-0 rounded-lg border border-line bg-white px-2 py-1 text-xs font-semibold outline-none focus:border-brand"
                              />
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={createItem}
                      disabled={creatingItem}
                      className="btn-primary w-full disabled:cursor-not-allowed disabled:bg-muted"
                    >
                      <span className="inline-flex items-center justify-center gap-2">{creatingItem ? null : <Plus className="h-4 w-4" aria-hidden="true" />}{creatingItem ? "Creating item..." : "Create item"}</span>
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {activeTab === "services" && (
        <section className="min-w-0 rounded-[28px] border border-line bg-white p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="font-mono text-xs uppercase tracking-[0.18em] text-muted">No inventory tracked</p>
              <h3 className="mt-1 flex items-center gap-2 text-xl font-bold"><Wrench className="h-5 w-5 text-brand" aria-hidden="true" />Service catalog</h3>
              <p className="mt-1 text-sm text-muted">Services are available in POS and do not change stock quantities.</p>
            </div>
            <button
              type="button"
              onClick={() => {
                setCreateItemForm((current) => ({ ...current, type: "SERVICE" }));
                setActiveTab("stock");
              }}
              className="btn-primary"
            >
              <span className="inline-flex items-center gap-2"><Wrench className="h-4 w-4" aria-hidden="true" />Create service</span>
            </button>
          </div>
          <div className="mt-4 overflow-x-auto rounded-2xl border border-line">
            {loading ? (
              <div className="p-5"><LoadingSkeleton variant="table" rows={4} /></div>
            ) : items.some((item) => item.type === "SERVICE") ? (
              <table className="min-w-full divide-y divide-line text-sm">
                <thead className="bg-surface text-left text-muted">
                  <tr>
                    <th className="px-4 py-3 font-medium">SKU</th>
                    <th className="px-4 py-3 font-medium">Service</th>
                    <th className="px-4 py-3 font-medium">Category</th>
                    <th className="px-4 py-3 text-right font-medium">Price</th>
                    <th className="px-4 py-3 text-right font-medium">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {items.filter((item) => item.type === "SERVICE").map((item) => (
                    <tr key={item.id}>
                      <td className="px-4 py-3 font-mono text-xs">{item.sku}</td>
                      <td className="px-4 py-3 font-medium">{item.name}</td>
                      <td className="px-4 py-3 text-muted">{item.category?.name ?? "—"}</td>
                      <td className="px-4 py-3 text-right font-semibold">Rs. {Number(item.sellingPrice ?? 0).toFixed(2)}</td>
                      <td className="px-4 py-3 text-right">
                        <button type="button" onClick={() => openEditItem(item)} className="rounded-lg border border-line bg-surface px-3 py-2 text-xs font-medium text-muted hover:border-brand hover:text-brand">
                          Edit
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="p-5 text-sm text-muted">No services yet. Create one with type SERVICE to sell it through POS.</p>
            )}
          </div>
        </section>
      )}

      {/* Tab: Category */}
      {activeTab === "category" && (
        <div className="xl:flex-1 xl:flex xl:flex-col xl:min-h-0">
          <div className="grid min-w-0 grid-cols-1 gap-5 xl:grid-cols-2 xl:flex-1 xl:min-h-0 xl:items-stretch">
            <div className="rounded-[28px] border border-line bg-white p-5">
              <p className="font-mono text-xs uppercase tracking-[0.18em] text-muted xl:shrink-0">Catalog setup</p>
              <h3 className="mt-1 flex items-center gap-2 text-xl font-bold xl:shrink-0"><Plus className="h-5 w-5 text-brand" aria-hidden="true" />New category</h3>
              <div className="mt-5 space-y-3">
                <input
                  value={createCategoryForm.name}
                  onChange={(event) =>
                    setCreateCategoryForm((current) => ({ ...current, name: event.target.value }))
                  }
                  placeholder="Category name"
                  className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm outline-none"
                />
                <input
                  value={createCategoryForm.description}
                  onChange={(event) =>
                    setCreateCategoryForm((current) => ({
                      ...current,
                      description: event.target.value,
                    }))
                  }
                  placeholder="Description (optional)"
                  className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm outline-none"
                />
                <button
                  type="button"
                  onClick={createCategory}
                  disabled={creatingCategory}
                  className="btn-secondary w-full disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {creatingCategory ? "Creating category..." : "Create category"}
                </button>
              </div>
            </div>

            <div className="rounded-[28px] border border-line bg-white p-5 xl:flex xl:flex-col xl:min-h-0">
              <p className="font-mono text-xs uppercase tracking-[0.18em] text-muted xl:shrink-0">All categories</p>
              <h3 className="mt-1 flex items-center gap-2 text-xl font-bold xl:shrink-0"><Tags className="h-5 w-5 text-brand" aria-hidden="true" />Category list</h3>
              <div className="mt-4 space-y-2 xl:flex-1 xl:overflow-y-auto xl:pr-1">
                {loading ? (
                  <LoadingSkeleton variant="list" rows={4} className="rounded-xl border border-dashed border-line bg-surface p-4" />
                ) : categories.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-line bg-surface p-4 text-sm text-muted">No categories yet.</p>
                ) : categories.map((cat) => (
                  <div key={cat.id} className="rounded-xl border border-line bg-surface px-3 py-2.5 text-sm">
                    <p className="font-semibold text-ink">{cat.name}</p>
                    {cat.description && <p className="mt-0.5 text-xs text-muted">{cat.description}</p>}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab: Brand */}
      {activeTab === "brand" && (
        <div className="xl:flex-1 xl:flex xl:flex-col xl:min-h-0">
          <div className="grid min-w-0 grid-cols-1 gap-5 xl:grid-cols-2 xl:flex-1 xl:min-h-0 xl:items-stretch">
            <div className="rounded-[28px] border border-line bg-white p-5">
              <p className="font-mono text-xs uppercase tracking-[0.18em] text-muted xl:shrink-0">Catalog setup</p>
              <h3 className="mt-1 flex items-center gap-2 text-xl font-bold xl:shrink-0"><Plus className="h-5 w-5 text-brand" aria-hidden="true" />New brand</h3>
              <div className="mt-5 space-y-3">
                <input
                  value={createBrandForm.name}
                  onChange={(event) =>
                    setCreateBrandForm((current) => ({ ...current, name: event.target.value }))
                  }
                  placeholder="Brand name"
                  className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm outline-none"
                />
                <input
                  value={createBrandForm.description}
                  onChange={(event) =>
                    setCreateBrandForm((current) => ({ ...current, description: event.target.value }))
                  }
                  placeholder="Description (optional)"
                  className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm outline-none"
                />
                <button
                  type="button"
                  onClick={createBrand}
                  disabled={creatingBrand}
                  className="btn-secondary w-full disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {creatingBrand ? "Creating brand..." : "Create brand"}
                </button>
              </div>
            </div>

            <div className="rounded-[28px] border border-line bg-white p-5 xl:flex xl:flex-col xl:min-h-0">
              <p className="font-mono text-xs uppercase tracking-[0.18em] text-muted xl:shrink-0">All brands</p>
              <h3 className="mt-1 flex items-center gap-2 text-xl font-bold xl:shrink-0"><Award className="h-5 w-5 text-brand" aria-hidden="true" />Brand list</h3>
              <div className="mt-4 space-y-2 xl:flex-1 xl:overflow-y-auto xl:pr-1">
                {loading ? (
                  <LoadingSkeleton variant="list" rows={4} className="rounded-xl border border-dashed border-line bg-surface p-4" />
                ) : brands.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-line bg-surface p-4 text-sm text-muted">No brands yet.</p>
                ) : brands.map((brand) => (
                  <div key={brand.id} className="rounded-xl border border-line bg-surface px-3 py-2.5 text-sm">
                    <p className="font-semibold text-ink">{brand.name}</p>
                    {brand.description && <p className="mt-0.5 text-xs text-muted">{brand.description}</p>}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
      {/* Tab: Restock */}
      {activeTab === "restock" && (
        <div className="xl:flex-1 xl:flex xl:flex-col xl:min-h-0">
          <div className="mb-4 flex w-fit gap-1 rounded-xl border border-line bg-surface p-1">
            <button
              type="button"
              onClick={() => setRestockView("batch")}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition ${
                restockView === "batch" ? "bg-white text-ink shadow-sm" : "text-muted hover:text-ink"
              }`}
            >
              <PackagePlus className="h-4 w-4" aria-hidden="true" />
              Restock batch
            </button>
            <button
              type="button"
              onClick={() => {
                setRestockView("history");
                setRestockHistoryPage(1);
              }}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition ${
                restockView === "history" ? "bg-white text-ink shadow-sm" : "text-muted hover:text-ink"
              }`}
            >
              <History className="h-4 w-4" aria-hidden="true" />
              Restocking history
            </button>
          </div>
          {restockView === "batch" ? (
            <div className="grid min-w-0 grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] xl:flex-1 xl:min-h-0 xl:items-stretch">

            {/* Left: settings + add-line form */}
            <div className="rounded-[28px] border border-line bg-white p-5 xl:flex xl:flex-col xl:min-h-0 xl:overflow-y-auto">
              <p className="font-mono text-xs uppercase tracking-[0.18em] text-muted">Inventory · Restock</p>
              <h3 className="mt-1 flex items-center gap-2 text-xl font-bold"><PackagePlus className="h-5 w-5 text-brand" aria-hidden="true" />Restock batch</h3>

              {/* Mode selector */}
              <div className="mt-4 flex rounded-xl border border-line bg-surface p-0.5 gap-0.5">
                {(["purchase", "adjust"] as const).map((m) => (
                  <button key={m} type="button" onClick={() => {
                    setRestockMode(m);
                    setBulkLines([]);
                    setAddItemId("");
                    setAddItemSearch("");
                    setAddQty("");
                    setAddDefaultSellingPrice("");
                    setAddLocId("");
                    setAddTierMode("none");
                    setAddExistingTierId("");
                    setAddUnitCost("");
                    setSharedLocationId("");
                  }}
                    className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold capitalize transition ${restockMode === m ? "bg-white shadow-sm text-ink" : "text-muted hover:text-ink"}`}>
                    {m === "purchase" ? <Truck className="h-3.5 w-3.5" aria-hidden="true" /> : <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />}
                    {m === "purchase" ? "Purchase" : "Adjust"}
                  </button>
                ))}
              </div>
              <p className="mt-2 text-xs text-muted">
                {restockMode === "purchase" && "Receive new stock from a supplier into a warehouse. All lines go to the same warehouse."}
                {restockMode === "adjust" && "Set exact quantities per location. Each line can have its own location."}
              </p>

              {/* Shared location */}
              <div className="mt-4 space-y-2">
                {restockMode === "purchase" && (
                  <div>
                    <label className="mb-1 block text-xs font-medium text-muted">Destination warehouse</label>
                    <select value={sharedLocationId}
                      onChange={(e) => { setSharedLocationId(e.target.value); setSharedLocationType("WAREHOUSE"); }}
                      className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm outline-none">
                      <option value="">Select warehouse…</option>
                      {warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
                    </select>
                  </div>
                )}
                {restockMode === "adjust" && (
                  <div>
                    <label className="mb-1 block text-xs font-medium text-muted">Location</label>
                    <select value={addLocId}
                      onChange={(e) => { const l = allLocations.find((x) => x.id === e.target.value); setAddLocId(e.target.value); if (l) setAddLocType(l.type); }}
                      className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm outline-none">
                      <option value="">Select location…</option>
                      {allLocations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                    </select>
                  </div>
                )}
              </div>

              {/* Divider */}
              <div className="my-4 border-t border-line" />
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-surface text-xs font-bold text-brand">
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
                <p className="text-sm font-semibold text-ink">Add item to batch</p>
              </div>

              <div className="mt-2 space-y-2">
                {/* Searchable item combobox */}
                <div className="relative">
                  <label htmlFor="restock-item-search" className="mb-1 block text-xs font-medium text-muted">
                    {restockMode === "purchase" ? "Item to restock" : "Item to adjust"}
                  </label>
                  <div className="relative">
                    <input
                      id="restock-item-search"
                      type="text"
                      value={addItemSearch}
                      disabled={!canSelectRestockItem}
                      onChange={(e) => { setAddItemSearch(e.target.value); setAddItemId(""); setAddDefaultSellingPrice(""); setAddItemOpen(true); }}
                      onFocus={() => { if (canSelectRestockItem) setAddItemOpen(true); }}
                      onBlur={() => setTimeout(() => setAddItemOpen(false), 150)}
                      placeholder={canSelectRestockItem
                        ? "Search items by name, SKU, or barcode…"
                        : "Select destination/location first"}
                      className="w-full rounded-xl border border-line bg-surface py-2.5 pl-3 pr-11 text-sm outline-none disabled:cursor-not-allowed disabled:opacity-60"
                    />
                    <div className="absolute right-1.5 top-1/2 -translate-y-1/2">
                      <BarcodeIconButton
                        disabled={!canSelectRestockItem}
                        onClick={() => { setCameraScannerTarget("restock-item"); setCameraScannerOpen(true); }}
                        label="Scan restock item barcode"
                      />
                    </div>
                  </div>
                  {canSelectRestockItem && addItemOpen && loading ? (
                    <div className="absolute z-50 mt-1 w-full rounded-xl border border-line bg-white p-2 shadow-lg">
                      <LoadingSkeleton variant="list" rows={3} />
                    </div>
                  ) : canSelectRestockItem && addItemOpen && (() => {
                    const q = addItemSearch.trim().toLowerCase();
                    const stockItems = items.filter((item) => item.type !== "SERVICE");
                    const filtered = q
                      ? stockItems.filter((it) => it.name.toLowerCase().includes(q) || it.sku.toLowerCase().includes(q) || it.barcode?.toLowerCase().includes(q))
                      : stockItems;
                    const totalQty = rows.reduce<Record<string, number>>((acc, r) => {
                      acc[r.itemId] = (acc[r.itemId] ?? 0) + r.quantity;
                      return acc;
                    }, {});
                    return filtered.length > 0 ? (
                      <ul className="absolute z-50 mt-1 max-h-56 w-full overflow-y-auto rounded-xl border border-line bg-white shadow-lg">
                        {filtered.map((it) => {
                          const qty = totalQty[it.id] ?? 0;
                          const isLow = rows.some((r) => r.itemId === it.id && r.quantity <= r.minQuantity);
                          return (
                            <li key={it.id}>
                              <button
                                type="button"
                                onMouseDown={async () => {
                                  setAddItemId(it.id); setAddItemSearch(`${it.name} (${it.sku})`); setAddItemOpen(false);
                                  setAddDefaultSellingPrice(String(Number(it.sellingPrice ?? 0)));
                                  if (restockMode === "purchase") {
                                    setAddTierMode("none"); setAddExistingTierId("");
                                  }
                                }}
                                className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm transition hover:bg-surface ${
                                  addItemId === it.id ? "bg-brand/10 font-semibold text-brand" : "text-ink"
                                }`}
                              >
                                <div className="min-w-0">
                                  <span className="font-medium">{it.name}</span>
                                  <span className="ml-2 font-mono text-xs text-muted">{it.sku}{it.barcode ? ` · ${it.barcode}` : ""}</span>
                                </div>
                                <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${
                                  qty === 0 ? "bg-gray-100 text-gray-500" :
                                  isLow ? "bg-rose-100 text-rose-700" :
                                  "bg-emerald-100 text-emerald-700"
                                }`}>
                                  {qty} in stock
                                </span>
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    ) : (
                      <div className="absolute z-50 mt-1 w-full rounded-xl border border-line bg-white p-2 shadow-lg">
                        <p className="px-2 py-1 text-sm text-muted">No items match &ldquo;{addItemSearch}&rdquo;</p>
                        <button type="button" onMouseDown={openNewRestockItem} className="mt-1 w-full rounded-lg bg-brand px-3 py-2 text-sm font-semibold text-white">
                          + Add a new item
                        </button>
                      </div>
                    );
                  })()}
                </div>

                {/* Price tier selection for purchase mode */}
                {restockMode === "purchase" && addItemId && (
                  <div className="space-y-2 rounded-xl border border-line bg-surface/50 p-3">
                    <div className="rounded-lg border border-line bg-white p-3">
                      <p className="text-xs font-semibold uppercase tracking-wide text-muted">
                        Current status · {warehouses.find((warehouse) => warehouse.id === sharedLocationId)?.name}
                      </p>
                      <p className="mt-2 text-sm font-semibold">
                        {loadingLocationQty
                          ? "Loading quantity…"
                          : currentLocationQty === null
                            ? "Warehouse quantity unavailable"
                            : `${currentLocationQty} currently in this warehouse`}
                      </p>
                      <div className="mt-2 grid gap-1 text-xs text-muted sm:grid-cols-2">
                        <p>Current cost: Rs.{Number(selectedRestockItem?.costPrice ?? 0).toFixed(2)}</p>
                        <p>Current default selling: Rs.{Number(selectedRestockItem?.sellingPrice ?? 0).toFixed(2)}</p>
                      </div>
                      <label className="mt-3 block text-xs font-medium text-muted">Default item selling price · shared across locations</label>
                      <input type="number" min="0" step="0.01" value={addDefaultSellingPrice}
                        onChange={(e) => setAddDefaultSellingPrice(e.target.value)}
                        placeholder="Leave unchanged"
                        className="mt-1 w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm outline-none" />
                      <div className="mt-3">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs font-semibold text-muted">Available price tiers</p>
                        </div>
                        {loadingTiers ? (
                          <LoadingSkeleton variant="list" rows={2} className="mt-2 max-w-xs" />
                        ) : itemTiers.filter((tier) => tier.isActive && tier.quantity > 0).length === 0 ? (
                          <p className="mt-1 text-xs text-muted">No stocked active tiers.</p>
                        ) : (
                          <ul className="mt-1 space-y-1">
                            {itemTiers.filter((tier) => tier.isActive && tier.quantity > 0).map((tier) => (
                              <li key={tier.id} className="flex flex-wrap justify-between gap-x-3 text-xs">
                                <span>{tier.label} · {tier.quantity} available</span>
                                <span>Cost Rs.{Number(tier.costPrice).toFixed(2)} · Sell Rs.{Number(tier.sellingPrice).toFixed(2)}</span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-muted">Cost &amp; batch pricing</p>
                    <input type="number" min="0" step="0.01" value={addUnitCost} onChange={(e) => setAddUnitCost(e.target.value)}
                      placeholder="Unit cost (optional)"
                      className="w-full rounded-xl border border-line bg-white px-3 py-2 text-sm outline-none" />
                    {loadingTiers ? (
                      <LoadingSkeleton variant="list" rows={2} className="max-w-xs" />
                    ) : (
                      <>
                        <select value={addTierMode} onChange={(e) => { setAddTierMode(e.target.value as "none" | "existing" | "new"); setAddExistingTierId(""); }}
                          className="w-full rounded-xl border border-line bg-white px-3 py-2 text-sm outline-none">
                          <option value="none">No tier (use item default price)</option>
                          {itemTiers.some((tier) => tier.isActive) && <option value="existing">Add to existing tier</option>}
                          <option value="new">Create new price tier</option>
                        </select>
                        {addTierMode === "existing" && itemTiers.some((tier) => tier.isActive) && (
                          <select value={addExistingTierId} onChange={(e) => setAddExistingTierId(e.target.value)}
                            className="w-full rounded-xl border border-line bg-white px-3 py-2 text-sm outline-none">
                            <option value="">Select tier…</option>
                            {itemTiers.filter((tier) => tier.isActive).map((t) => (
                              <option key={t.id} value={t.id}>
                                {t.label} — Rs.{Number(t.sellingPrice).toFixed(2)} ({t.quantity} in stock{!t.isActive ? ", archived" : ""})
                              </option>
                            ))}
                          </select>
                        )}
                        {addTierMode === "new" && (
                          <div className="space-y-2">
                            <input type="text" value={addNewTierLabel} onChange={(e) => setAddNewTierLabel(e.target.value)}
                              placeholder="Tier label (e.g. Batch Jan 2026)"
                              className="w-full rounded-xl border border-line bg-white px-3 py-2 text-sm outline-none" />
                            <div className="flex gap-2">
                              <input type="number" min="0" step="0.01" value={addNewTierSellingPrice} onChange={(e) => setAddNewTierSellingPrice(e.target.value)}
                                placeholder="Selling price"
                                className="flex-1 rounded-xl border border-line bg-white px-3 py-2 text-sm outline-none" />
                              <input type="number" min="0" step="0.01" value={addNewTierDiscountPrice} onChange={(e) => setAddNewTierDiscountPrice(e.target.value)}
                                placeholder="Discount price"
                                className="flex-1 rounded-xl border border-line bg-white px-3 py-2 text-sm outline-none" />
                            </div>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}

                <div className="flex gap-2">
                  <input type="number" min="1" value={addQty} onChange={(e) => setAddQty(e.target.value)} disabled={!addItemId}
                    placeholder={restockMode === "adjust" ? "New qty" : "Qty to add"}
                    className="w-28 rounded-xl border border-line bg-surface px-3 py-2.5 text-sm outline-none disabled:cursor-not-allowed disabled:opacity-60" />
                  <input type="text" value={addNote} onChange={(e) => setAddNote(e.target.value)} disabled={!addItemId}
                    placeholder="Note (optional)"
                    className="flex-1 rounded-xl border border-line bg-surface px-3 py-2.5 text-sm outline-none disabled:cursor-not-allowed disabled:opacity-60" />
                </div>

                <button
                  type="button"
                  onClick={addBulkLine}
                  disabled={!canSelectRestockItem || !addItemId}
                  className="btn-primary w-full disabled:cursor-not-allowed disabled:opacity-60">
                  Add item to batch
                </button>
              </div>
            </div>

            {/* Right: batch queue + submit */}
            <div className="rounded-[28px] border border-line bg-white p-5 xl:flex xl:flex-col xl:min-h-0">
              <div className="flex items-center justify-between xl:shrink-0">
                <div>
                  <p className="font-mono text-xs uppercase tracking-[0.18em] text-muted">Review before submitting</p>
                  <h3 className="mt-1 text-xl font-bold">
                    {bulkLines.length === 0
                      ? "Nothing added yet"
                      : `${bulkLines.length} line${bulkLines.length !== 1 ? "s" : ""} · ${bulkLines.reduce((total, line) => total + (parseInt(line.qty, 10) || 0), 0)} total units`}
                  </h3>
                </div>
                {bulkLines.length > 0 && (
                  <button type="button" onClick={() => setBulkLines([])}
                    className="text-xs text-muted hover:text-rose-600 transition">
                    Clear all
                  </button>
                )}
              </div>

              {/* Low-stock quick-add reference */}
              {bulkLines.length === 0 && lowStockSuggestions.length > 0 && (
                <div className="mt-4 xl:shrink-0">
                  <p className="text-xs font-medium text-muted mb-2">Quick-add low-stock items:</p>
                  <div className="flex flex-wrap gap-2">
                    {lowStockSuggestions.map((r) => (
                      <button key={`${r.locationType}-${r.id}`} type="button"
                        onClick={() => addLowStockToBatch(r)}
                        className="rounded-full border border-rose-200 bg-rose-50 px-3 py-1 text-xs font-medium text-rose-700 transition hover:bg-rose-100">
                        {r.name} <span className="opacity-60">({r.quantity}/{r.minQuantity})</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Line items */}
              <div className="mt-4 xl:flex-1 xl:overflow-y-auto xl:pr-1 space-y-2">
                {bulkLines.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-line bg-surface p-4 text-sm text-muted text-center">
                    Choose a destination, select an item, and add its quantity. Your items will appear here for review.
                  </p>
                ) : bulkLines.map((line, idx) => {
                  const item = items.find((i) => i.id === line.itemId);
                  const locName = allLocations.find((l) => l.id === line.locationId)?.name ?? "—";
                  return (
                    <div key={line.id} className="flex items-center gap-3 rounded-xl border border-line bg-surface px-3 py-2.5">
                      <span className="w-6 shrink-0 text-center text-xs font-mono text-muted">{idx + 1}</span>
                      <div className="flex-1 min-w-0">
                        <p className="truncate text-sm font-semibold text-ink">{item?.name ?? "Unknown"}</p>
                        <p className="truncate text-xs text-muted font-mono">
                          {item?.sku} · {restockMode === "adjust" ? locName : ""}
                          {restockMode === "purchase" && line.tierLabel
                            ? ` · ${line.tierLabel} · Rs.${Number(line.tierSellingPrice ?? 0).toFixed(2)}`
                            : ""}
                          {restockMode === "purchase" && line.defaultSellingPrice !== undefined
                            ? ` · item default Rs.${Number(line.defaultSellingPrice).toFixed(2)}`
                            : ""}
                          {line.note && ` · ${line.note}`}
                        </p>
                      </div>
                      <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold ${
                        restockMode === "purchase" ? "bg-emerald-100 text-emerald-700" : "bg-sky-100 text-sky-700"
                      }`}>
                        {restockMode === "adjust" ? `→ ${line.qty}` : `+${line.qty}`}
                      </span>
                      <button type="button" onClick={() => removeLine(line.id)} aria-label={`Remove ${item?.name ?? "item"} from batch`}
                        className="shrink-0 rounded-lg px-2 py-1 text-muted hover:text-rose-600 transition text-sm">
                        ✕
                      </button>
                    </div>
                  );
                })}
              </div>

              {/* Submit */}
              <div className="mt-4 xl:shrink-0 space-y-2">
                {bulkLines.length > 0 && (
                  <div className="rounded-xl bg-surface px-4 py-3 text-xs text-muted">
                    <span className="font-semibold text-ink">{bulkLines.length} line{bulkLines.length !== 1 ? "s" : ""}</span>
                    {" · "}
                    {restockMode === "purchase" && `Purchase → ${warehouses.find((w) => w.id === sharedLocationId)?.name ?? "warehouse"}`}
                    {restockMode === "adjust" && "Manual adjustment per location"}
                  </div>
                )}
                <button type="button" onClick={handleBulkSubmit} disabled={restocking || bulkLines.length === 0}
                  className="btn-primary w-full disabled:cursor-not-allowed disabled:opacity-60">
                  {restocking
                    ? `Processing ${bulkLines.length} line${bulkLines.length !== 1 ? "s" : ""}…`
                    : restockMode === "purchase"
                      ? `Receive stock (${bulkLines.length})`
                      : `Save adjustment (${bulkLines.length})`}
                </button>
              </div>
            </div>
            </div>
          ) : (
            <section className="rounded-[28px] border border-line bg-white p-5 xl:flex-1 xl:min-h-0 xl:flex xl:flex-col">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-mono text-xs uppercase tracking-[0.18em] text-muted">Inventory · Restock</p>
                  <h3 className="mt-1 flex items-center gap-2 text-xl font-bold">
                    <History className="h-5 w-5 text-brand" aria-hidden="true" />
                    Restocking history
                  </h3>
                  <p className="mt-1 text-sm text-muted">
                    Previously received stock, newest first. Older receipts are shown individually because they were not batch-tracked.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setRestockHistoryPage(1);
                    setRestockHistoryRefreshKey((key) => key + 1);
                  }}
                  disabled={restockHistoryLoading}
                  className="rounded-xl border border-line px-3 py-2 text-sm font-semibold text-ink transition hover:border-brand disabled:opacity-50"
                >
                  Refresh
                </button>
              </div>

              {restockHistoryError && (
                <p role="alert" className="mt-4 text-sm font-medium text-rose-600">{restockHistoryError}</p>
              )}
              <div className="mt-4 space-y-3 xl:min-h-0 xl:flex-1 xl:overflow-y-auto xl:pr-1">
                {restockHistoryLoading && restockHistory.length === 0 ? (
                  <LoadingSkeleton variant="list" rows={4} />
                ) : restockHistoryBatches.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-line bg-surface p-6 text-center text-sm text-muted">
                    No restocking history found.
                  </p>
                ) : restockHistoryBatches.map((batch) => {
                  const expanded = expandedRestockBatches.has(batch.id);
                  const warehouseName = restockHistoryWarehouses.find((warehouse) => warehouse.id === batch.warehouseId)?.name
                    ?? warehouses.find((warehouse) => warehouse.id === batch.warehouseId)?.name
                    ?? batch.warehouseId
                    ?? "—";
                  return (
                    <article key={batch.id} className="overflow-hidden rounded-2xl border border-line">
                      <div className="grid grid-cols-2 items-center gap-x-4 gap-y-3 bg-white p-4 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,0.9fr)_minmax(0,0.9fr)_auto]">
                        <div className="min-w-0">
                          <p className="font-semibold text-ink">
                            {batch.batchId ? `Batch ${batch.batchId.slice(0, 8).toUpperCase()}` : "Legacy receipt"}
                          </p>
                          <p className="mt-1 text-xs text-muted">{new Date(batch.createdAt).toLocaleString()}</p>
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs text-muted">Warehouse</p>
                          <p className="mt-0.5 truncate text-sm font-medium text-ink" title={warehouseName}>{warehouseName}</p>
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs text-muted">Items · Total units</p>
                          <p className="mt-0.5 text-sm font-semibold text-emerald-700">
                            {batch.movements.length} · +{batch.totalQuantity}
                          </p>
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs text-muted">Received by</p>
                          <p className="mt-0.5 truncate text-sm font-medium text-ink" title={batch.receivedBy ?? "—"}>{batch.receivedBy ?? "—"}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => toggleRestockBatch(batch.id)}
                          aria-expanded={expanded}
                          className="inline-flex items-center justify-center gap-1 whitespace-nowrap rounded-lg border border-line px-3 py-2 text-sm font-semibold text-ink hover:border-brand"
                        >
                          {expanded ? "Hide items" : "View items"}
                          <ChevronDown className={`h-4 w-4 transition-transform ${expanded ? "rotate-180" : ""}`} aria-hidden="true" />
                        </button>
                      </div>
                      {expanded && (
                        <div className="border-t border-line bg-surface p-4">
                          <div className="space-y-2">
                            {batch.movements.map((movement) => (
                              <div key={movement.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 rounded-xl border border-line bg-white px-3 py-2.5">
                                <div className="min-w-0">
                                  <p className="text-sm font-semibold text-ink">{movement.item.name}</p>
                                  <p className="font-mono text-xs text-muted">{movement.item.sku}</p>
                                </div>
                                <p className="rounded-full bg-emerald-50 px-2.5 py-1 text-sm font-semibold text-emerald-700">+{movement.quantity}</p>
                                {movement.note && <p className="col-span-2 break-words text-xs text-muted">{movement.note}</p>}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>

              <div className="mt-4 flex shrink-0 flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-muted">
                  Showing {restockHistoryBatches.length} batches ({restockHistory.length} of {restockHistoryTotal} item receipts)
                </p>
                {restockHistory.length < restockHistoryTotal && (
                  <button
                    type="button"
                    onClick={() => {
                      if (restockHistoryError) {
                        setRestockHistoryRefreshKey((key) => key + 1);
                      } else {
                        setRestockHistoryPage((page) => page + 1);
                      }
                    }}
                    disabled={restockHistoryLoading}
                    className="rounded-lg border border-line px-3 py-1.5 text-sm font-semibold disabled:opacity-40"
                  >
                    {restockHistoryLoading ? "Loading…" : restockHistoryError ? "Retry loading" : "Load older history"}
                  </button>
                )}
              </div>
            </section>
          )}
        </div>
      )}

      {newRestockItemOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-ink/40 p-4">
          <div className="w-full max-w-lg rounded-[24px] border border-line bg-white p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-mono text-xs uppercase tracking-[0.14em] text-muted">Restock item</p>
                <h3 className="mt-1 flex items-center gap-2 text-xl font-bold"><Plus className="h-5 w-5 text-brand" aria-hidden="true" />Add new item</h3>
              </div>
              <button type="button" onClick={() => setNewRestockItemOpen(false)} className="h-8 w-8 rounded-lg border border-line text-muted">×</button>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <label className="text-xs font-medium text-muted">Item Code / SKU
                <input value={createItemForm.sku} onChange={(e) => setCreateItemForm((current) => ({ ...current, sku: e.target.value }))} className="mt-1 w-full rounded-xl border border-line px-3 py-2.5 text-sm text-ink outline-none" />
              </label>
              <label className="text-xs font-medium text-muted">Barcode
                <div className="relative mt-1">
                  <input value={createItemForm.barcode} onChange={(e) => setCreateItemForm((current) => ({ ...current, barcode: e.target.value }))} className="w-full rounded-xl border border-line py-2.5 pl-3 pr-11 text-sm text-ink outline-none" />
                  <div className="absolute right-1.5 top-1/2 -translate-y-1/2">
                    <BarcodeIconButton onClick={() => { setCameraScannerTarget("modal-barcode"); setCameraScannerOpen(true); }} label="Scan item barcode" />
                  </div>
                </div>
              </label>
              <label className="text-xs font-medium text-muted sm:col-span-2">Item name
                <input value={createItemForm.name} onChange={(e) => {
                  const name = e.target.value;
                  setCreateItemForm((current) => ({
                    ...current,
                    name,
                    categoryId: inferCategoryId(name, categories) || current.categoryId,
                  }));
                }} className="mt-1 w-full rounded-xl border border-line px-3 py-2.5 text-sm text-ink outline-none" />
              </label>
              <label className="text-xs font-medium text-muted">Category
                <select value={createItemForm.categoryId} onChange={(e) => setCreateItemForm((current) => ({ ...current, categoryId: e.target.value }))} className="mt-1 w-full rounded-xl border border-line px-3 py-2.5 text-sm text-ink outline-none">
                  <option value="">Select category…</option>
                  {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
                </select>
              </label>
              <label className="text-xs font-medium text-muted">Brand
                <select value={createItemForm.brandId} onChange={(e) => setCreateItemForm((current) => ({ ...current, brandId: e.target.value }))} className="mt-1 w-full rounded-xl border border-line px-3 py-2.5 text-sm text-ink outline-none">
                  <option value="">No brand</option>
                  {brands.map((brand) => <option key={brand.id} value={brand.id}>{brand.name}</option>)}
                </select>
              </label>
              <label className="text-xs font-medium text-muted">Cost price
                <input type="number" min="0" step="0.01" value={createItemForm.costPrice} onChange={(e) => setCreateItemForm((current) => ({ ...current, costPrice: e.target.value }))} className="mt-1 w-full rounded-xl border border-line px-3 py-2.5 text-sm text-ink outline-none" />
              </label>
              <label className="text-xs font-medium text-muted">Selling price
                <input type="number" min="0" step="0.01" value={createItemForm.sellingPrice} onChange={(e) => setCreateItemForm((current) => ({ ...current, sellingPrice: e.target.value }))} className="mt-1 w-full rounded-xl border border-line px-3 py-2.5 text-sm text-ink outline-none" />
              </label>
              <label className="text-xs font-medium text-muted sm:col-span-2">Description
                <input value={createItemForm.description} onChange={(e) => setCreateItemForm((current) => ({ ...current, description: e.target.value }))} className="mt-1 w-full rounded-xl border border-line px-3 py-2.5 text-sm text-ink outline-none" />
              </label>
            </div>
            {newRestockItemError && <p className="mt-3 text-sm font-medium text-rose-600">{newRestockItemError}</p>}
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setNewRestockItemOpen(false)} className="rounded-xl border border-line px-4 py-2 text-sm font-semibold">Cancel</button>
              <button type="button" onClick={createRestockItem} disabled={creatingItem} className="btn-primary disabled:opacity-60">{creatingItem ? "Checking…" : "Check & add item"}</button>
            </div>
          </div>
        </div>
      )}

      <CameraBarcodeScannerModal
        open={cameraScannerOpen}
        onClose={() => setCameraScannerOpen(false)}
        onDetected={(code) => {
          if (cameraScannerTarget === "edit-barcode") {
            setEditItemForm((current) => ({ ...current, barcode: code }));
          } else if (cameraScannerTarget === "create-barcode") {
            setCreateItemForm((current) => ({ ...current, barcode: code }));
          } else if (cameraScannerTarget === "modal-barcode") {
            setCreateItemForm((current) => ({ ...current, barcode: code }));
          } else if (cameraScannerTarget === "restock-item") {
            setAddItemSearch(code);
            setAddItemId("");
            setAddItemOpen(true);
          } else {
            setSearch(code);
            stockSearchInputRef.current?.focus();
          }
        }}
        title="Scan stock barcode"
      />
      <ItemBarcodePrintModal
        open={barcodePrintOpen}
        items={barcodePrintItem ? [barcodePrintItem] : []}
        onClose={() => {
          setBarcodePrintOpen(false);
          setBarcodePrintItem(null);
        }}
      />
    </div>
  );
}
