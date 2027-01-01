import { prisma } from '../../config/database';
import { AppError, notFound, conflict } from '../../shared/middleware/errorHandler';
import { ItemType, LocationType, MovementType } from '../../generated/prisma/enums';
import * as repo from './inventory.repository';
import type {
  CreateItemInput,
  UpdateItemInput,
  ListItemsInput,
  CreateCategoryInput,
  CreateBrandInput,
  CreateWarehouseInput,
  CreateOutletInput,
  UpdateOutletInput,
  PurchaseStockInput,
  TransferStockInput,
  AdjustStockInput,
  SetMinStockInput,
  ListMovementsInput,
  InventoryStockInput,
  StockFilterInput,
  CreatePriceTierInput,
  UpdatePriceTierInput,
} from './inventory.schema';
import { getPaginationArgs } from '../../shared/utils/pagination';

const assertStockTrackedItem = (item: { type: ItemType }) => {
  if (item.type === ItemType.SERVICE) {
    throw new AppError('Service items do not have inventory stock.', 400);
  }
};

// ---------------------------------------------------------------------------
// Items
// ---------------------------------------------------------------------------

const inferCategoryName = (itemName: string): string | null => {
  const normalized = itemName.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

  if (/\b(back|rear)\s*cover|backcover/.test(normalized)) return 'BACKCOVERS';
  if (/\b(tempered|temperd|tempre|screen\s*protector|guard)\b/.test(normalized)) return 'TEMPERDS';
  if (/\b(display|dispaly|lcd|oled|touch\s*glass|screen)\b/.test(normalized)) return 'DISPLAY';
  if (/\b(power\s*riban|power\s*ribbon|ribbon|flex|volume\s*key|power\s*key|button)\b/.test(normalized)) return 'CHARGING FLEX';
  if (/\bouter\s*key\b/.test(normalized)) return 'OUT KEY';
  if (/\b(charging\s*dock|charger\s*dock)\b/.test(normalized)) return 'CHARGER DOCK';
  if (/\b(port|connector)\b/.test(normalized)) return 'CHARGER DOCK';
  if (/\b(cam\s*glass|camera\s*glass)\b/.test(normalized)) return 'CAM GLASS';
  if (/\b(camera|cam)\b/.test(normalized)) return 'CAM GLASS';
  if (/\b(battery)\b/.test(normalized)) return 'BATTERYS';
  if (/\b(speaker).*\b(repair)\b/.test(normalized)) return 'SPEAKER - REPAIR';
  if (/\b(speaker|microphone|mic|spk)\b/.test(normalized)) return 'SPEAKERS';
  if (/\b(power\s*bank|powerbank)\b/.test(normalized)) return 'POWER BANK';
  if (/\b(car\s*charger)\b/.test(normalized)) return 'CAR CHARGER';
  if (/\b(phone\s*charger|wall\s*charger)\b/.test(normalized)) return 'PHONE CHARGERS';
  if (/\b(power\s*cable)\b/.test(normalized)) return 'POWER CABLE';
  if (/\b(earbuds|earbud)\b/.test(normalized)) return 'EARBUDS';
  if (/\b(earphones|earphone|headphone|head\s*set)\b/.test(normalized)) return 'EARPHONES';
  if (/\bphone\b/.test(normalized) && !/phone\s*charger/.test(normalized)) return 'PHONES';
  if (/\b(cable|charging|usb|lightning|type\s*c|data\s*cable)\b/.test(normalized)) return 'CHARGING CABLES';
  if (/\b(case|cover|backcover|back\s*cover)\b/.test(normalized)) return 'BACKCOVERS';

  return null;
};

export const createItem = async (data: CreateItemInput) => {
  const existing = await repo.findItemBySku(data.sku);
  if (existing) throw conflict(`Item Code/SKU "${data.sku}" is already in use`);

  if (data.barcode && data.barcode !== '0000') {
    const barcodeTaken = await repo.findItemByBarcode(data.barcode);
    if (barcodeTaken) throw conflict(`Barcode "${data.barcode}" is already in use`);
  }

  let resolvedCategoryId = data.categoryId;
  if (!resolvedCategoryId) {
    const inferredName = inferCategoryName(data.name);
    if (inferredName) {
      const inferredCategory = await repo.findCategoryByName(inferredName);
      resolvedCategoryId = inferredCategory?.id;
    }
  }
  if (!resolvedCategoryId) throw new AppError('Category could not be inferred. Please provide categoryId.', 400);

  const [category, brand] = await Promise.all([
    repo.findCategoryById(resolvedCategoryId),
    data.brandId ? repo.findBrandById(data.brandId) : Promise.resolve(null),
  ]);
  if (!category) throw notFound('Category');
  if (data.brandId && !brand) throw notFound('Brand');

  return repo.createItem({ ...data, categoryId: resolvedCategoryId });
};

export const updateItem = async (id: string, data: UpdateItemInput) => {
  const item = await repo.findItemById(id);
  if (!item) throw notFound('Item');
  if (data.type !== undefined && (item.type === ItemType.SERVICE) !== (data.type === ItemType.SERVICE)) {
    throw new AppError('An item cannot be changed between service and stock-tracked types.', 400);
  }

  if (data.sku && data.sku !== item.sku) {
    const skuTaken = await repo.findItemBySku(data.sku);
    if (skuTaken) throw conflict(`Item Code/SKU "${data.sku}" is already in use`);
  }
  if (data.barcode && data.barcode !== '0000') {
    const barcodeTaken = await repo.findItemByBarcode(data.barcode);
    if (barcodeTaken && barcodeTaken.id !== id) {
      throw conflict(`Barcode "${data.barcode}" is already in use`);
    }
  }
  if (data.categoryId) {
    const cat = await repo.findCategoryById(data.categoryId);
    if (!cat) throw notFound('Category');
  }
  if (data.brandId) {
    const brand = await repo.findBrandById(data.brandId);
    if (!brand) throw notFound('Brand');
  }

  return repo.updateItem(id, data);
};

export const getItemById = async (id: string) => {
  const item = await repo.findItemById(id);
  if (!item) throw notFound('Item');
  return item;
};

export const listItems = async (input: ListItemsInput) => {
  const { skip, take, search } = getPaginationArgs(input);
  const [data, total] = await repo.listItems(skip, take, {
    search,
    type: input.type,
    excludeServices: input.excludeServices,
    categoryId: input.categoryId,
    brandId: input.brandId,
    isActive: input.isActive,
  });
  return { data, total, page: input.page, limit: input.limit };
};

export const deactivateItem = async (id: string) => {
  const item = await repo.findItemById(id);
  if (!item) throw notFound('Item');
  return repo.deactivateItem(id);
};

// ---------------------------------------------------------------------------
// Categories
// ---------------------------------------------------------------------------

export const listCategories = () => repo.findAllCategories();

export const createCategory = async (data: CreateCategoryInput) => {
  const existing = await repo.findCategoryByName(data.name);
  if (existing) throw conflict(`Category "${data.name}" already exists`);

  if (data.parentId) {
    const parent = await repo.findCategoryById(data.parentId);
    if (!parent) throw notFound('Parent category');
  }

  return repo.createCategory(data);
};

// ---------------------------------------------------------------------------
// Brands
// ---------------------------------------------------------------------------

export const listBrands = () => repo.findAllBrands();

export const createBrand = async (data: CreateBrandInput) => {
  const existing = await repo.findBrandByName(data.name);
  if (existing) throw conflict(`Brand "${data.name}" already exists`);
  return repo.createBrand(data);
};

// ---------------------------------------------------------------------------
// Warehouses
// ---------------------------------------------------------------------------

export const listWarehouses = (includeInactive = false) => repo.findAllWarehouses(includeInactive);

export const createWarehouse = async (data: CreateWarehouseInput) => {
  const existing = await repo.findAllWarehouses(true).then((wh) =>
    wh.find((w) => w.name.toLowerCase() === data.name.toLowerCase()),
  );
  if (existing) throw conflict(`Warehouse "${data.name}" already exists`);
  return repo.createWarehouse(data);
};

export const getWarehouseStock = async (warehouseId: string, input: StockFilterInput) => {
  const wh = await repo.findWarehouseById(warehouseId);
  if (!wh) throw notFound('Warehouse');

  const { skip, take, search } = getPaginationArgs(input);
  const [data, total] = await repo.getWarehouseStock(warehouseId, skip, take, {
    search,
    lowStockOnly: input.lowStockOnly,
  });
  return { data, total, page: input.page, limit: input.limit };
};

// ---------------------------------------------------------------------------
// Outlets
// ---------------------------------------------------------------------------

export const listOutlets = (includeInactive = false) => repo.findAllOutlets(includeInactive);

export const updateWarehouse = async (id: string, data: { name?: string; address?: string | null }) => {
  const warehouse = await repo.findWarehouseById(id);
  if (!warehouse) throw notFound('Warehouse');
  if (data.name) {
    const existing = await repo.findAllWarehouses(true).then((wh) =>
      wh.find((w) => w.id !== id && w.name.toLowerCase() === data.name!.toLowerCase()),
    );
    if (existing) throw conflict(`Warehouse "${data.name}" already exists`);
  }
  return repo.updateWarehouse(id, data);
};

export const deactivateWarehouse = async (id: string) => {
  const warehouse = await repo.findWarehouseById(id);
  if (!warehouse) throw notFound('Warehouse');
  if (!warehouse.isActive) return warehouse;
  return repo.deactivateWarehouse(id);
};

export const createOutlet = async (data: CreateOutletInput) => {
  const existing = await repo.findAllOutlets(true).then((ots) =>
    ots.find((o) => o.name.toLowerCase() === data.name.toLowerCase()),
  );
  if (existing) throw conflict(`Outlet "${data.name}" already exists`);
  return repo.createOutlet(data);
};

export const updateOutlet = async (id: string, data: UpdateOutletInput) => {
  const outlet = await repo.findOutletById(id);
  if (!outlet) throw notFound('Outlet');
  if (data.name && data.name.toLowerCase() !== outlet.name.toLowerCase()) {
    const duplicate = await repo.findAllOutlets(true).then((outlets) =>
      outlets.find((item) => item.id !== id && item.name.toLowerCase() === data.name?.toLowerCase()),
    );
    if (duplicate) throw conflict(`Outlet "${data.name}" already exists`);
  }
  return repo.updateOutlet(id, data);
};

export const deactivateOutlet = async (id: string) => {
  const outlet = await repo.findOutletById(id);
  if (!outlet) throw notFound('Outlet');
  if (!outlet.isActive) return outlet;
  const [, updated] = await repo.deactivateOutlet(id);
  return updated;
};

export const getOutletStock = async (outletId: string, input: StockFilterInput) => {
  const outlet = await repo.findOutletById(outletId);
  if (!outlet) throw notFound('Outlet');

  const { skip, take, search } = getPaginationArgs(input);
  const [data, total] = await repo.getOutletStock(outletId, skip, take, {
    search,
    lowStockOnly: input.lowStockOnly,
  });
  return { data, total, page: input.page, limit: input.limit };
};

export const getInventoryStock = async (input: InventoryStockInput) => {
  const { skip, take } = getPaginationArgs(input);
  const { data, total, totalUnits, lowStockCount } = await repo.getInventoryStockPage(input, skip, take);
  return {
    data,
    total,
    totalUnits,
    lowStockCount,
    page: input.page,
    limit: input.limit,
  };
};

// ---------------------------------------------------------------------------
// Stock: Purchase — receive stock from supplier into a warehouse
// Supports optional price tier: create new tier or add to existing tier.
// ---------------------------------------------------------------------------

export const purchaseStock = async (data: PurchaseStockInput, userId: string) => {
  const [warehouse, item] = await Promise.all([
    repo.findWarehouseById(data.warehouseId),
    repo.findItemById(data.itemId),
  ]);
  if (!warehouse) throw notFound('Warehouse');
  if (!item) throw notFound('Item');
  if (!item.isActive) throw new AppError('Item is inactive', 400);
  assertStockTrackedItem(item);

  // Validate tier if provided
  if (data.tierId) {
    const tier = await repo.findTierById(data.tierId);
    if (!tier) throw notFound('Price tier');
    if (tier.itemId !== data.itemId) throw new AppError('Tier does not belong to this item', 400);
    if (!tier.isActive) throw new AppError('Price tier is archived', 400);
  }

  await prisma.$transaction(async (tx) => {
    await repo.upsertWarehouseStock(tx, data.warehouseId, data.itemId, data.quantity);
    await repo.createMovement(tx, {
      movementType: MovementType.PURCHASE,
      quantity: data.quantity,
      note: data.note,
      referenceId: data.batchId,
      itemId: data.itemId,
      toType: LocationType.WAREHOUSE,
      toId: data.warehouseId,
      createdBy: userId,
    });

    // Handle price tier
    if (data.tierId) {
      // Add quantity to existing tier
      await repo.updateTierQuantity(tx, data.tierId, data.quantity);
    } else if (data.newTier) {
      // Create a brand-new tier for this batch
      const costPrice = data.unitCost ?? Number(item.costPrice);
      await repo.createPriceTier(tx, {
        itemId: data.itemId,
        label: data.newTier.label,
        costPrice,
        sellingPrice: data.newTier.sellingPrice,
        discountPrice: data.newTier.discountPrice,
        quantity: data.quantity,
        createdById: userId,
      });
    }

    if (data.defaultSellingPrice !== undefined) {
      await tx.item.update({
        where: { id: data.itemId },
        data: { sellingPrice: data.defaultSellingPrice },
      });
    }
  });
};

// ---------------------------------------------------------------------------
// Stock: Transfer — move stock between any two locations atomically
// ---------------------------------------------------------------------------

export const transferStock = async (data: TransferStockInput, userId: string) => {
  // Validate both locations and the item
  const [fromLocation, toLocation, item] = await Promise.all([
    data.fromType === 'WAREHOUSE'
      ? repo.findWarehouseById(data.fromId)
      : repo.findOutletById(data.fromId),
    data.toType === 'WAREHOUSE'
      ? repo.findWarehouseById(data.toId)
      : repo.findOutletById(data.toId),
    repo.findItemById(data.itemId),
  ]);

  if (!fromLocation) throw notFound(`Source ${data.fromType.toLowerCase()}`);
  if (!toLocation) throw notFound(`Destination ${data.toType.toLowerCase()}`);
  if (!item) throw notFound('Item');
  if (!item.isActive) throw new AppError('Item is inactive', 400);
  assertStockTrackedItem(item);

  await prisma.$transaction(async (tx) => {
    // Read and validate source stock within the transaction
    const sourceStock =
      data.fromType === 'WAREHOUSE'
        ? await repo.getWarehouseStockInTx(tx, data.fromId, data.itemId)
        : await repo.getOutletStockInTx(tx, data.fromId, data.itemId);

    if (!sourceStock || sourceStock.quantity < data.quantity) {
      throw new AppError(
        `Insufficient stock at source location (available: ${sourceStock?.quantity ?? 0})`,
        400,
      );
    }

    // Decrement source
    if (data.fromType === 'WAREHOUSE') {
      await repo.upsertWarehouseStock(tx, data.fromId, data.itemId, -data.quantity);
    } else {
      await repo.upsertOutletStock(tx, data.fromId, data.itemId, -data.quantity);
    }

    // Increment destination
    if (data.toType === 'WAREHOUSE') {
      await repo.upsertWarehouseStock(tx, data.toId, data.itemId, data.quantity);
    } else {
      await repo.upsertOutletStock(tx, data.toId, data.itemId, data.quantity);
    }

    await repo.createMovement(tx, {
      movementType: MovementType.TRANSFER,
      quantity: data.quantity,
      note: data.note,
      itemId: data.itemId,
      fromType: data.fromType as LocationType,
      fromId: data.fromId,
      toType: data.toType as LocationType,
      toId: data.toId,
      createdBy: userId,
    });
  });
};

// ---------------------------------------------------------------------------
// Stock: Adjustment — set an absolute quantity and record the delta
// ---------------------------------------------------------------------------

export const adjustStock = async (data: AdjustStockInput, userId: string) => {
  const [location, item] = await Promise.all([
    data.locationType === 'WAREHOUSE'
      ? repo.findWarehouseById(data.locationId)
      : repo.findOutletById(data.locationId),
    repo.findItemById(data.itemId),
  ]);

  if (!location) throw notFound(data.locationType.charAt(0) + data.locationType.slice(1).toLowerCase());
  if (!item) throw notFound('Item');
  assertStockTrackedItem(item);

  await prisma.$transaction(async (tx) => {
    // Get current stock within tx
    const current =
      data.locationType === 'WAREHOUSE'
        ? await repo.getWarehouseStockInTx(tx, data.locationId, data.itemId)
        : await repo.getOutletStockInTx(tx, data.locationId, data.itemId);

    const currentQty = current?.quantity ?? 0;
    const diff = data.newQuantity - currentQty;

    // Set new quantity
    if (data.locationType === 'WAREHOUSE') {
      await repo.setWarehouseStock(tx, data.locationId, data.itemId, data.newQuantity);
    } else {
      await repo.setOutletStock(tx, data.locationId, data.itemId, data.newQuantity);
    }

    await repo.createMovement(tx, {
      movementType: MovementType.ADJUSTMENT,
      // Record the absolute magnitude; the note captures direction
      quantity: Math.abs(diff) || 0,
      note: data.note ?? `Adjusted from ${currentQty} → ${data.newQuantity} (${diff >= 0 ? '+' : ''}${diff})`,
      itemId: data.itemId,
      fromType: diff < 0 ? (data.locationType as LocationType) : undefined,
      fromId: diff < 0 ? data.locationId : undefined,
      toType: diff > 0 ? (data.locationType as LocationType) : undefined,
      toId: diff > 0 ? data.locationId : undefined,
      createdBy: userId,
    });
  });
};

// ---------------------------------------------------------------------------
// Stock: Set min quantity threshold (for low-stock alerting)
// ---------------------------------------------------------------------------

export const setMinStock = async (data: SetMinStockInput) => {
  const item = await repo.findItemById(data.itemId);
  if (!item) throw notFound('Item');
  assertStockTrackedItem(item);

  if (data.locationType === 'WAREHOUSE') {
    const wh = await repo.findWarehouseById(data.locationId);
    if (!wh) throw notFound('Warehouse');
    return repo.updateMinWarehouseStock(data.locationId, data.itemId, data.minQuantity);
  }
  const outlet = await repo.findOutletById(data.locationId);
  if (!outlet) throw notFound('Outlet');
  return repo.updateMinOutletStock(data.locationId, data.itemId, data.minQuantity);
};

// ---------------------------------------------------------------------------
// Stock: Deduct for a sale (called by Sales module)
// ---------------------------------------------------------------------------

export const deductSaleStock = async (
  outletId: string,
  itemId: string,
  quantity: number,
  userId: string,
  saleId?: string,
) => {
  const item = await repo.findItemById(itemId);
  if (!item) throw notFound('Item');
  assertStockTrackedItem(item);

  await prisma.$transaction(async (tx) => {
    const stock = await repo.getOutletStockInTx(tx, outletId, itemId);
    if (!stock || stock.quantity < quantity) {
      throw new AppError(
        `Insufficient outlet stock (available: ${stock?.quantity ?? 0})`,
        400,
      );
    }
    await repo.upsertOutletStock(tx, outletId, itemId, -quantity);
    await repo.createMovement(tx, {
      movementType: MovementType.SALE,
      quantity,
      referenceId: saleId,
      itemId,
      fromType: LocationType.OUTLET,
      fromId: outletId,
      createdBy: userId,
    });
  });
};

// ---------------------------------------------------------------------------
// Movements
// ---------------------------------------------------------------------------

export const listMovements = async (input: ListMovementsInput) => {
  const { skip, take } = getPaginationArgs(input);
  const [data, total] = await repo.listMovements(skip, take, {
    itemId: input.itemId,
    movementType: input.movementType as MovementType | undefined,
    fromDate: input.fromDate,
    toDate: input.toDate,
  });
  return { data, total, page: input.page, limit: input.limit };
};

// ---------------------------------------------------------------------------
// Price Tiers
// ---------------------------------------------------------------------------

export const listPriceTiers = async (itemId: string, includeArchived = false) => {
  const item = await repo.findItemById(itemId);
  if (!item) throw notFound('Item');
  if (item.type === ItemType.SERVICE) return [];
  return includeArchived
    ? repo.findAllTiersByItemId(itemId)
    : repo.findActiveTiersByItemId(itemId);
};

export const createPriceTier = async (
  itemId: string,
  data: CreatePriceTierInput,
  userId: string,
) => {
  const item = await repo.findItemById(itemId);
  if (!item) throw notFound('Item');
  if (!item.isActive) throw new AppError('Item is inactive', 400);
  assertStockTrackedItem(item);

  return prisma.$transaction((tx) =>
    repo.createPriceTier(tx, {
      itemId,
      label: data.label,
      costPrice: data.costPrice,
      sellingPrice: data.sellingPrice,
      discountPrice: data.discountPrice,
      quantity: data.quantity,
      note: data.note,
      createdById: userId,
    }),
  );
};

export const updatePriceTier = async (tierId: string, data: UpdatePriceTierInput) => {
  const tier = await repo.findTierById(tierId);
  if (!tier) throw notFound('Price tier');
  return repo.updateTier(tierId, data);
};

export const archivePriceTier = async (tierId: string) => {
  const tier = await repo.findTierById(tierId);
  if (!tier) throw notFound('Price tier');
  if (!tier.isActive) throw conflict('Price tier is already archived');
  return repo.archiveTier(tierId);
};

