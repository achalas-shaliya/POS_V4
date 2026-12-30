This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Repair QR sticker printing

Open **Repairs -> QR stickers** to allocate unique 4-up repair label batches. The backend persists batches so staff can reprint by batch ID without consuming more serial numbers.

The preferred transport is the Windows USB queue for the Xprinter XP-365B. Set `NEXT_PUBLIC_QR_USB_PRINTER_NAME` to the exact name shown in Windows **Printers & scanners**, or enter it in the sticker modal. The backend sends RAW TSPL directly to that printer queue with WinSpool; it must run on Windows for USB printing.

For the native Windows print dialog, select **Windows Print Dialog (USB printer)**. Clicking **Open print dialog** opens a dedicated sticker print tab and invokes the browser print dialog, allowing staff to choose the USB printer and printer settings normally.

For Windows, configure separate printer queues:

- **Label/Gap queue:** Seagull or vendor Xprinter TSPL driver, 41 mm x 32 mm, 2 mm gap; used only by the TSPL bridge.
- **POS receipt queue:** existing ESC/POS queue for bills and receipts; never assign QR sticker jobs to this queue.

To test: print Sheet 1, verify `REP-0000000001` through `REP-0000000004`, and scan all four quadrants. Adjust dot scaling/slot positions in `src/lib/qr-stickers.ts` if needed. The browser print fallback is isolated on `@media print` pages of `41mm x 32mm` and is not a substitute for RAW TSPL hardware printing.

## Inventory item barcode printing

In **Inventory → Stock**, open an item with **Edit**. Its barcode field has a **Generate** action and a **Print barcode** action. Printing is disabled when the barcode is empty; if a generated or edited barcode has not been saved yet, the print action saves that barcode first. Labels include the full item name, barcode, selling price (`Rs. 0.00` format), and selected/default outlet name, with a 1.5 mm content inset. Configure label count, dimensions, and rows/columns in the print preview, then select the printer in the browser dialog.

## Credit sales

Select **Sell on credit** at checkout, enter the customer name and phone and a settlement date, and optionally collect a partial payment. Sales History labels credit bills as outstanding, overdue, or settled. Credit Sales in the dashboard lists outstanding and settled sales and allows staff with `payments:create` to record installments. An open register at the sale's outlet is required.

Returns and voids are unavailable for credit sales, including settled credit sales. Staff with `inventory:manage` can review and manually send a WhatsApp free-text reminder; Meta's customer-service window restrictions apply. Apply backend Prisma migrations before using this feature.

## Developer role

Apply the backend migrations, then assign the DEVELOPER role to an existing user in Admin and sign in again as that user. Developers have all permissions and can select an active role in the dashboard sidebar, including returning to DEVELOPER. The selection is shared across tabs in the same browser session; transactions are real and remain attributed to the Developer account. Mutation logs record the active role. Discount approvals still require an enrolled authenticator.

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
