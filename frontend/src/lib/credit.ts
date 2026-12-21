import type { SaleReceipt } from "./api";

export function getCreditStatus(
  sale: Pick<SaleReceipt, "creditDueDate" | "creditBalance">,
  now = new Date(),
): "Overdue" | "Outstanding" | "Settled" | null {
  if (!sale.creditDueDate || sale.creditBalance == null) return null;
  if (Number(sale.creditBalance) <= 0) return "Settled";

  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  return sale.creditDueDate.slice(0, 10) < today ? "Overdue" : "Outstanding";
}
