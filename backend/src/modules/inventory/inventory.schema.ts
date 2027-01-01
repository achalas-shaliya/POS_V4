import { z } from 'zod';
import { paginationSchema } from '../../shared/utils/pagination';

// ---------------------------------------------------------------------------
// Items
// ---------------------------------------------------------------------------
export const createItemSchema = z.object({
  sku: z.string().min(1).max(50),
  barcode: z.string().trim().min(1).max(100).optional().nullable(),
  name: z.string().min(1).max(150),
  description: z.string().max(1000).optional(),
  type: z.enum(['ACCESSORY', 'SPARE_PART', 'TOOL', 'SERVICE']).default('ACCESSORY'),
  unit: z.enum(['PIECE', 'BOX', 'SET', 'PAIR']).default('PIECE'),
  costPrice: z.number().nonnegative(),
  sellingPrice: z.number().nonnegative(),
  discountPrice: z.number().min(0).default(0),
  categoryId: z.string().uuid().optional(),
  brandId: z.string().uuid().optional(),
});

export const updateItemSchema = createItemSchema.partial();

export const listItemsSchema = paginationSchema.extend({
  type: z.enum(['ACCESSORY', 'SPARE_PART', 'TOOL', 'SERVICE']).optional(),
  excludeServices: z.enum(['true', 'false']).transform((value) => value === 'true').optional(),
  categoryId: z.string().uuid().optional(),
  brandId: z.string().uuid().optional(),
  isActive: z.coerce.boolean().optional(),
});

// ---------------------------------------------------------------------------
// Categories
// ---------------------------------------------------------------------------
export const createCategorySchema = z.object({
  name: z.string().min(1).max(100),
  description: z.string().max(255).optional(),
  parentId: z.string().uuid().optional(),
});

// ---------------------------------------------------------------------------
// Brands
// ---------------------------------------------------------------------------
export const createBrandSchema = z.object({
  name: z.string().min(1).max(100),
  description: z.string().max(255).optional(),
});

// ---------------------------------------------------------------------------
// Warehouses
// ---------------------------------------------------------------------------
export const createWarehouseSchema = z.object({
  name: z.string().min(1).max(100),
  address: z.string().max(255).optional(),
});

export const updateWarehouseSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  address: z.string().max(255).nullable().optional(),
});

// ---------------------------------------------------------------------------
// Outlets
// ---------------------------------------------------------------------------
export const createOutletSchema = z.object({
  name: z.string().min(1).max(100),
  address: z.string().max(255).optional(),
  phone: z.string().max(20).optional(),
  logoUrl: z.string().max(3000000).optional().nullable(),
});

export const updateOutletSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  address: z.string().max(255).nullable().optional(),
  phone: z.string().max(20).nullable().optional(),
  logoUrl: z.string().max(3000000).nullable().optional(),
});

// ---------------------------------------------------------------------------
// Stock operations
// ---------------------------------------------------------------------------

// Sub-schema for creating a new price tier inline during a purchase
export const newTierSchema = z.object({
  label: z.string().min(1).max(100),
  sellingPrice: z.number().nonnegative(),
  discountPrice: z.number().min(0).default(0),
});

export const purchaseStockSchema = z.object({
  warehouseId: z.string().uuid(),
  itemId: z.string().uuid(),
  quantity: z.number().int().positive(),
  batchId: z.string().uuid().optional(),
  note: z.string().max(500).optional(),
  // Tier support: supply exactly one of tierId OR newTier (or neither for tier-less restock)
  tierId: z.string().uuid().optional(),
  newTier: newTierSchema.optional(),
  // Cost price paid for this purchase batch (used to populate/compare tier cost)
  unitCost: z.number().nonnegative().optional(),
  defaultSellingPrice: z.number().nonnegative().optional(),
});

// ---------------------------------------------------------------------------
// Price Tier management
// ---------------------------------------------------------------------------
export const createPriceTierSchema = z.object({
  label: z.string().min(1).max(100),
  costPrice: z.number().nonnegative(),
  sellingPrice: z.number().nonnegative(),
  discountPrice: z.number().min(0).default(0),
  quantity: z.number().int().nonnegative().default(0),
  note: z.string().max(500).optional(),
});

export const updatePriceTierSchema = z.object({
  label: z.string().min(1).max(100).optional(),
  sellingPrice: z.number().nonnegative().optional(),
  discountPrice: z.number().min(0).optional(),
  note: z.string().max(500).optional(),
});

export const tierIdParamSchema = z.object({ tierId: z.string().uuid() });
export const itemIdParamSchema  = z.object({ id: z.string().uuid() });

export const transferStockSchema = z
  .object({
    fromType: z.enum(['WAREHOUSE', 'OUTLET']),
    fromId: z.string().uuid(),
    toType: z.enum(['WAREHOUSE', 'OUTLET']),
    toId: z.string().uuid(),
    itemId: z.string().uuid(),
    quantity: z.number().int().positive(),
    note: z.string().max(500).optional(),
  })
  .refine((d) => !(d.fromType === d.toType && d.fromId === d.toId), {
    message: 'Source and destination cannot be the same location',
  });

export const adjustStockSchema = z.object({
  locationType: z.enum(['WAREHOUSE', 'OUTLET']),
  locationId: z.string().uuid(),
  itemId: z.string().uuid(),
  newQuantity: z.number().int().nonnegative(),
  note: z.string().max(500).optional(),
});

export const setMinStockSchema = z.object({
  locationType: z.enum(['WAREHOUSE', 'OUTLET']),
  locationId: z.string().uuid(),
  itemId: z.string().uuid(),
  minQuantity: z.number().int().nonnegative(),
});

// ---------------------------------------------------------------------------
// Stock movements filter
// ---------------------------------------------------------------------------
export const listMovementsSchema = paginationSchema.extend({
  itemId: z.string().uuid().optional(),
  movementType: z
    .enum(['PURCHASE', 'TRANSFER', 'SALE', 'RETURN', 'ADJUSTMENT'])
    .optional(),
  fromDate: z.string().datetime({ offset: true }).optional(),
  toDate: z.string().datetime({ offset: true }).optional(),
});

export const stockFilterSchema = paginationSchema.extend({
  lowStockOnly: z
    .enum(['true', 'false'])
    .transform((value) => value === 'true')
    .optional(),
});

export const inventoryStockSchema = stockFilterSchema.extend({
  locationType: z.enum(['WAREHOUSE', 'OUTLET']).optional(),
  locationId: z.string().uuid().optional(),
  itemId: z.string().uuid().optional(),
});

// ---------------------------------------------------------------------------
// Inferred types
// ---------------------------------------------------------------------------
export type CreateItemInput = z.infer<typeof createItemSchema>;
export type UpdateItemInput = z.infer<typeof updateItemSchema>;
export type ListItemsInput = z.infer<typeof listItemsSchema>;
export type CreateCategoryInput = z.infer<typeof createCategorySchema>;
export type CreateBrandInput = z.infer<typeof createBrandSchema>;
export type CreateWarehouseInput = z.infer<typeof createWarehouseSchema>;
export type UpdateWarehouseInput = z.infer<typeof updateWarehouseSchema>;
export type CreateOutletInput = z.infer<typeof createOutletSchema>;
export type UpdateOutletInput = z.infer<typeof updateOutletSchema>;
export type PurchaseStockInput = z.infer<typeof purchaseStockSchema>;
export type TransferStockInput = z.infer<typeof transferStockSchema>;
export type AdjustStockInput = z.infer<typeof adjustStockSchema>;
export type SetMinStockInput = z.infer<typeof setMinStockSchema>;
export type ListMovementsInput = z.infer<typeof listMovementsSchema>;
export type StockFilterInput = z.infer<typeof stockFilterSchema>;
export type InventoryStockInput = z.infer<typeof inventoryStockSchema>;
export type CreatePriceTierInput = z.infer<typeof createPriceTierSchema>;
export type UpdatePriceTierInput = z.infer<typeof updatePriceTierSchema>;
