export async function loadAllPages<T>(
  loadPage: (page: number) => Promise<{ data: T[]; meta?: { page: number; totalPages: number } }>,
): Promise<T[]> {
  const rows: T[] = [];
  let page = 1;
  let totalPages: number;
  do {
    const response = await loadPage(page);
    if (!response.meta || response.meta.page !== page || !Number.isInteger(response.meta.totalPages) || response.meta.totalPages < 0) {
      throw new Error("Invalid pagination metadata.");
    }
    rows.push(...response.data);
    totalPages = response.meta.totalPages;
    page += 1;
  } while (page <= totalPages);
  return rows;
}
