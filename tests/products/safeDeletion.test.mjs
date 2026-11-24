// Offline tests for the safety rules. No Neon credentials or real DB writes.
// Run from the package root: node --test tests/safeDeletion.test.mjs
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const repositorySource = await readFile(
  new URL("../../backend/lambdas/products/repositories/productRepository.js", import.meta.url),
  "utf8"
);

let moduleCounter = 0;
async function loadRepository(fakePool) {
  globalThis.__productRepositoryTestPool = fakePool;
  const source = repositorySource.replace(
    'import { pool } from "../../../shared/database/database.js";',
    "const pool = globalThis.__productRepositoryTestPool;"
  );
  assert.notEqual(source, repositorySource, "Database import must be replaced in this offline test");
  return import(`data:text/javascript;base64,${Buffer.from(source).toString("base64")}#${++moduleCounter}`);
}

const PRODUCT = {
  id: "f08a954b-abdd-441f-819e-5ca527c821ff",
  name: "Disposable Product",
  sku: "HOU-DELETE1",
  barcode: "999999900000001"
};

function fakeDatabase(options = {}) {
  const sqlExecuted = [];
  const row = (rows) => ({ rows, rowCount: rows.length });
  const client = {
    async query(sql) {
      const statement = sql.trim();
      sqlExecuted.push(statement);
      if (statement === "BEGIN" || statement === "ROLLBACK" || statement === "COMMIT") {
        return row([]);
      }
      if (statement.startsWith("SELECT id, name, sku, barcode FROM public.products")) {
        return row(options.missing ? [] : [PRODUCT]);
      }
      if (statement.startsWith("SELECT on_hand, reserved, moving_average_cost, version")) {
        return row(options.stock ?? [{ on_hand: 0, reserved: 0, moving_average_cost: "0.0000", version: "0" }]);
      }
      if (statement.startsWith("SELECT on_hand, reserved, version")) {
        return row(options.branchStock ?? [{ on_hand: 0, reserved: 0, version: "0" }]);
      }
      if (statement.startsWith("SELECT 1 FROM public.outbox_events")) {
        return row(options.outbox ? [{ found: 1 }] : []);
      }
      if (statement.includes("FROM pg_catalog.pg_constraint AS fk")) {
        return row(options.foreignKeys ?? []);
      }
      if (statement.startsWith("SELECT 1 FROM")) {
        return row(options.hasReference ? [{ found: 1 }] : []);
      }
      if (statement.startsWith("DELETE FROM public.products")) {
        if (options.foreignKeyRace) {
          const error = new Error("foreign key violation");
          error.code = "23503";
          throw error;
        }
        return row([PRODUCT]);
      }
      if (statement.startsWith("DELETE FROM") || statement.startsWith("INSERT INTO public.audit_log")) {
        return row([]);
      }
      throw new Error(`Unexpected query in offline test: ${statement}`);
    },
    release() {
      sqlExecuted.push("RELEASE");
    }
  };
  return {
    sqlExecuted,
    pool: { connect: async () => client, query: (...args) => client.query(...args) }
  };
}

test("untouched product deletes only the product and zero-balance setup rows", async () => {
  const db = fakeDatabase();
  const repo = await loadRepository(db.pool);
  const result = await repo.deleteProductIfEligible(PRODUCT.id);

  assert.equal(result.status, "deleted");
  assert.equal(result.product.sku, PRODUCT.sku);
  assert.ok(db.sqlExecuted.some((sql) => sql.includes("FROM public.products WHERE id = $1 FOR UPDATE")));
  assert.ok(db.sqlExecuted.some((sql) => sql.startsWith("DELETE FROM public.branch_stock_balances")));
  assert.ok(db.sqlExecuted.some((sql) => sql.startsWith("DELETE FROM public.stock_balances")));
  assert.ok(db.sqlExecuted.some((sql) => sql.startsWith("INSERT INTO public.audit_log")));
  assert.ok(db.sqlExecuted.includes("COMMIT"));
  assert.ok(!db.sqlExecuted.some((sql) => sql.startsWith("DELETE FROM public.sale_items")));
});

test("sale/order/history foreign-key references prevent deletion even if stock is zero", async () => {
  const db = fakeDatabase({
    hasReference: true,
    foreignKeys: [{
      child_schema: "public", child_table: "sale_items",
      child_column: "product_id", parent_column: "id", child_column_count: 1
    }]
  });
  const repo = await loadRepository(db.pool);
  const result = await repo.deleteProductIfEligible(PRODUCT.id);
  assert.equal(result.status, "in_use");
  assert.match(result.reason, /sale_items/);
  assert.ok(db.sqlExecuted.includes("ROLLBACK"));
  assert.ok(!db.sqlExecuted.some((sql) => sql.startsWith("DELETE FROM")));
});

test("a nonzero balance or previously updated version blocks deletion", async () => {
  for (const branchStock of [
    [{ on_hand: 1, reserved: 0, version: "0" }],
    [{ on_hand: 0, reserved: 0, version: "5" }]
  ]) {
    const db = fakeDatabase({ branchStock });
    const repo = await loadRepository(db.pool);
    const result = await repo.deleteProductIfEligible(PRODUCT.id);
    assert.equal(result.status, "in_use");
    assert.ok(db.sqlExecuted.includes("ROLLBACK"));
  }
});

test("an outbox reference blocks deletion", async () => {
  const db = fakeDatabase({ outbox: true });
  const repo = await loadRepository(db.pool);
  const result = await repo.deleteProductIfEligible(PRODUCT.id);
  assert.equal(result.status, "in_use");
  assert.match(result.reason, /event/);
});

test("a nonexistent product returns not_found without deleting anything", async () => {
  const db = fakeDatabase({ missing: true });
  const repo = await loadRepository(db.pool);
  const result = await repo.deleteProductIfEligible(PRODUCT.id);
  assert.equal(result.status, "not_found");
  assert.ok(db.sqlExecuted.includes("ROLLBACK"));
  assert.ok(!db.sqlExecuted.some((sql) => sql.startsWith("DELETE FROM")));
});

test("a late FK violation rolls back the entire deletion transaction", async () => {
  const db = fakeDatabase({ foreignKeyRace: true });
  const repo = await loadRepository(db.pool);
  await assert.rejects(() => repo.deleteProductIfEligible(PRODUCT.id), { code: "23503" });
  assert.ok(db.sqlExecuted.includes("ROLLBACK"));
  assert.ok(!db.sqlExecuted.includes("COMMIT"));
});

test("eligibility preview is read-only and reports the same safety rules", async () => {
  const db = fakeDatabase();
  const repo = await loadRepository(db.pool);
  const result = await repo.findProductDeletionEligibility(PRODUCT.id);
  assert.equal(result.can_delete, true);
  assert.ok(!db.sqlExecuted.some((sql) => sql === "BEGIN" || sql.startsWith("DELETE FROM")));
});
