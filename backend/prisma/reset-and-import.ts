import 'dotenv/config';
import ExcelJS from 'exceljs';
import mariadb from 'mariadb';
import { prisma } from '../src/config/database';

const workbookPath = process.argv[2] || 'C:\\Users\\achal\\Downloads\\stock_value_report_2026-12-12.xlsx';

const option4Categories = [
  'BACKCOVERS', 'BATTERYS', 'CAM GLASS', 'CAR CHARGER', 'CHARGER DOCK',
  'CHARGING CABLES', 'CHARGING FLEX', 'DISPLAY', 'EARBUDS', 'EARPHONES',
  'HEAD SET', 'HEADPHONES', 'MRMORY CARDS', 'OTG', 'OTHER ITEMS', 'OUT KEY',
  'PC SPEAKERS', 'PEN DRIVE', 'PHONE CHARGERS', 'PHONES', 'POWER BANK',
  'POWER CABLE', 'SPEAKER - REPAIR', 'SPEAKERS', 'TEMPERDS', 'WATCH',
];

const inferCategory = (itemName: string): string => {
  const name = itemName.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

  if (/\b(back|rear)\s*cover|backcover/.test(name)) return 'BACKCOVERS';
  if (/\b(battery|batterys)\b/.test(name)) return 'BATTERYS';
  if (/\b(cam\s*glass|camera\s*glass)\b/.test(name)) return 'CAM GLASS';
  if (/\b(car\s*charger)\b/.test(name)) return 'CAR CHARGER';
  if (/\b(charging\s*dock|charger\s*dock|dock|connector|port)\b/.test(name)) return 'CHARGER DOCK';
  if (/\botg\b/.test(name)) return 'OTG';
  if (/\bpower\s*cable\b/.test(name)) return 'POWER CABLE';
  if (/\b(cable|charging|usb|lightning|type\s*c|data)\b/.test(name)) return 'CHARGING CABLES';
  if (/\b(power\s*ribbon|power\s*riban|ribbon|flex|button|key)\b/.test(name)) {
    return /\bouter\s*key|\bout\s*key|volume\s*key|power\s*key/.test(name) ? 'OUT KEY' : 'CHARGING FLEX';
  }
  if (/\b(display|dispaly|lcd|oled|touch\s*glass|screen)\b/.test(name)) {
    return /\b(tempered|temperd|screen\s*protector|guard)\b/.test(name) ? 'TEMPERDS' : 'DISPLAY';
  }
  if (/\btempered|temperd|tempre|screen\s*protector|guard\b/.test(name)) return 'TEMPERDS';
  if (/\bearbuds|earbud\b/.test(name)) return 'EARBUDS';
  if (/\bheadphone|earphone|head\s*set\b/.test(name)) return 'EARPHONES';
  if (/\bmemory\s*card|micro\s*sd|sd\s*card\b/.test(name)) return 'MRMORY CARDS';
  if (/\bpen\s*drive|pendrive|usb\s*flash\b/.test(name)) return 'PEN DRIVE';
  if (/\bphone\s*charger|wall\s*charger\b/.test(name)) return 'PHONE CHARGERS';
  if (/\bpower\s*bank|powerbank\b/.test(name)) return 'POWER BANK';
  if (/\bspeaker\b/.test(name) && /\brepair\b/.test(name)) return 'SPEAKER - REPAIR';
  if (/\bpc\s*speaker\b/.test(name)) return 'PC SPEAKERS';
  if (/\bspeaker|microphone|microphone|mic|spk\b/.test(name)) return 'SPEAKERS';
  if (/\bwatch\b/.test(name)) return 'WATCH';
  if (/\bphone|iphone|samsung|xiaomi|vivo|oppo|realme|redmi|tecno|infinix|huawei|nokia\b/.test(name)) return 'PHONES';

  return 'OTHER ITEMS';
};

const inferType = (category: string): 'ACCESSORY' | 'SPARE_PART' | 'TOOL' => {
  if ([
    'BATTERYS', 'CAM GLASS', 'CHARGER DOCK', 'CHARGING FLEX', 'DISPLAY',
    'OUT KEY', 'SPEAKER - REPAIR', 'SPEAKERS', 'BACKCOVERS', 'TEMPERDS',
  ].includes(category)) return 'SPARE_PART';
  return 'ACCESSORY';
};

const numberValue = (value: unknown): number => {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (typeof value === 'string') {
    const parsed = Number(value.replace(/,/g, '').trim());
    return Number.isFinite(parsed) ? parsed : 0;
  }
  if (value && typeof value === 'object' && 'result' in value) {
    return numberValue((value as { result?: unknown }).result);
  }
  return 0;
};

const calculateItemDiscount = (sellingPrice: number): number => {
  const wholePrice = Math.max(0, Math.trunc(sellingPrice));
  return wholePrice % 100;
};

async function main() {
  console.log(`Resetting database and importing ${workbookPath}`);

  const databaseUrl = new URL(process.env.DATABASE_URL!);
  const resetConnection = await mariadb.createConnection({
    host: databaseUrl.hostname,
    port: Number(databaseUrl.port || 3306),
    user: decodeURIComponent(databaseUrl.username),
    password: decodeURIComponent(databaseUrl.password),
    database: databaseUrl.pathname.replace(/^\//, ''),
  });

  const preserve = new Set(['users', 'roles', 'permissions', 'role_permissions', '_prisma_migrations']);
  await resetConnection.query('SET FOREIGN_KEY_CHECKS = 0');
  const tableRows = await resetConnection.query('SHOW TABLES') as Array<Record<string, unknown>>;
  for (const row of tableRows) {
    const tableName = Object.values(row)[0] as string;
    if (preserve.has(tableName)) continue;
    await resetConnection.query(`DELETE FROM \`${tableName.replace(/`/g, '``')}\``);
  }
  await resetConnection.query('SET FOREIGN_KEY_CHECKS = 1');
  await resetConnection.end();

  const categoryRecords = await Promise.all(
    option4Categories.map((name) => prisma.category.upsert({
      where: { name },
      update: {},
      create: { name },
      select: { id: true, name: true },
    })),
  );
  const categoryIdByName = new Map(categoryRecords.map((category) => [category.name, category.id]));

  const warehouse = await prisma.warehouse.create({ data: { name: 'Main Warehouse', address: 'Bulathsinhala' } });
  const outlet = await prisma.outlet.create({ data: { name: 'Sagara Mobile', address: 'Main street, Bulathsinhala' } });

  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(workbookPath);
  const sheet = workbook.worksheets[0];
  if (!sheet) throw new Error('Workbook has no worksheet');

  const items = new Map<string, {
    sku: string;
    name: string;
    costPrice: number;
    sellingPrice: number;
    discountPrice: number;
    stock: number;
    categoryName: string;
  }>();

  for (let rowNumber = 6; rowNumber <= sheet.rowCount; rowNumber += 1) {
    const row = sheet.getRow(rowNumber);
    const sku = String(row.getCell(1).value ?? '').trim();
    const name = String(row.getCell(2).value ?? '').trim();
    if (!sku || sku === 'TOTALS:' || !name) continue;

    const stock = Math.max(0, Math.trunc(numberValue(row.getCell(4).value)));
    const costPrice = Math.max(0, numberValue(row.getCell(5).value));
    const sellingPrice = Math.max(0, numberValue(row.getCell(6).value));
    const discountPrice = calculateItemDiscount(sellingPrice);
    row.getCell(7).value = discountPrice;
    row.getCell(8).value = Math.max(0, sellingPrice - discountPrice);
    const categoryName = inferCategory(name);
    const key = sku.toUpperCase();

    if (items.has(key)) {
      const existing = items.get(key)!;
      existing.stock += stock;
      if (existing.name.length < name.length) existing.name = name;
      continue;
    }

    items.set(key, {
      sku: sku.slice(0, 50),
      name: name.slice(0, 150),
      costPrice,
      sellingPrice,
      discountPrice,
      stock,
      categoryName,
    });
  }

  await workbook.xlsx.writeFile(workbookPath);

  const itemRows = [...items.values()];
  await prisma.item.createMany({
    data: itemRows.map((item) => ({
      sku: item.sku,
      name: item.name,
      barcode: null,
      description: null,
      type: inferType(item.categoryName),
      unit: 'PIECE',
      costPrice: item.costPrice,
      sellingPrice: item.sellingPrice,
      discountPrice: item.discountPrice,
      isActive: true,
      categoryId: categoryIdByName.get(item.categoryName)!,
    })),
  });

  const importedItems = await prisma.item.findMany({
    where: { sku: { in: itemRows.map((item) => item.sku) } },
    select: { id: true, sku: true },
  });
  const itemIdBySku = new Map(importedItems.map((item) => [item.sku.toUpperCase(), item.id]));
  const stockRows = itemRows
    .map((item) => ({
      itemId: itemIdBySku.get(item.sku.toUpperCase()),
      outletId: outlet.id,
      quantity: item.stock,
      minQuantity: 0,
    }))
    .filter((row): row is { itemId: string; outletId: string; quantity: number; minQuantity: number } => !!row.itemId);

  await prisma.outletStock.createMany({ data: stockRows });

  const categoryCounts = new Map<string, number>();
  for (const item of itemRows) {
    categoryCounts.set(item.categoryName, (categoryCounts.get(item.categoryName) ?? 0) + 1);
  }

  console.log(`Imported ${itemRows.length} unique items`);
  console.log(`Categories used: ${categoryCounts.size}`);
  console.log(`Created warehouse: ${warehouse.name}`);
  console.log(`Created outlet: ${outlet.name}`);
  console.log(`Blank/negative stock normalized to 0`);
  console.log(`Duplicate Item Codes merged into one item`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
