import { strict as assert } from "node:assert";
import { test } from "node:test";
import { loadAllPages } from "../src/lib/load-all-pages";

test("loads stock beyond the first 500 rows", async () => {
  const pages: number[] = [];
  const rows = await loadAllPages(async (page) => {
    pages.push(page);
    return {
      data: page === 1 ? Array.from({ length: 500 }, (_, i) => i) : [500],
      meta: { page, totalPages: 2 },
    };
  });
  assert.deepEqual(pages, [1, 2]);
  assert.equal(rows.length, 501);
  assert.equal(rows[500], 500);
});

test("handles an empty result and rejects invalid metadata or a failed page", async () => {
  assert.deepEqual(await loadAllPages(async () => ({ data: [], meta: { page: 1, totalPages: 0 } })), []);
  await assert.rejects(loadAllPages(async () => ({ data: [] })), /pagination metadata/);
  await assert.rejects(loadAllPages(async (page) => {
    if (page === 2) throw new Error("Stock request failed");
    return { data: [1], meta: { page, totalPages: 2 } };
  }), /Stock request failed/);
});
