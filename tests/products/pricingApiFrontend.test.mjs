import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { makePricingApi, pricingRequest } from "../../frontend/src/services/pricingApi.js";

const previousFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = previousFetch;
});

test("missing Cognito token prevents even a read-only pricing request", async () => {
  let calls = 0;
  globalThis.fetch = async () => { calls += 1; throw new Error("Must not reach network"); };
  await assert.rejects(pricingRequest("/api/pricing/rules", null), /Cognito authentication/);
  await assert.rejects(pricingRequest("/api/pricing/rules", async () => null), /Sign in with Cognito/);
  assert.equal(calls, 0);
});

test("reads use a freshly obtained access token and the protected endpoint", async () => {
  const requests = [];
  let tokenIndex = 0;
  globalThis.fetch = async (url, options) => {
    requests.push({ url, options });
    return { ok: true, json: async () => ({ count: 0, rules: [] }) };
  };
  const api = makePricingApi(async () => `access-${++tokenIndex}`);
  assert.deepEqual((await api.rules()).rules, []);
  await api.rules();
  assert.equal(requests[0].url, "/api/pricing/rules");
  assert.equal(requests[0].options.headers.Authorization, "Bearer access-1");
  assert.equal(requests[1].options.headers.Authorization, "Bearer access-2");
  assert.equal(requests[0].options.method, "GET");
});

test("batch draft and Owner application use the expected paths and JSON", async () => {
  const requests = [];
  globalThis.fetch = async (url, options) => {
    requests.push({ url, options });
    return { ok: true, json: async () => ({ batch: { id: "batch-id", status: "DRAFT" } }) };
  };
  const api = makePricingApi(async () => "signed-access-token");
  const adjustment = { product_ids: ["product-id"], adjustment: { mode: "FIXED", direction: "INCREASE", amount: "5.00" }, reason: "Supplier price change" };
  await api.createBatch(adjustment);
  await api.apply("batch-id");
  assert.equal(requests[0].url, "/api/repricing/batches");
  assert.equal(requests[0].options.method, "POST");
  assert.deepEqual(JSON.parse(requests[0].options.body), adjustment);
  assert.equal(requests[1].url, "/api/repricing/batches/batch-id/apply");
  assert.equal(requests[1].options.method, "PATCH");
  assert.equal(requests[1].options.body, undefined);
});

test("backend authentication errors are displayed without exposing the token", async () => {
  globalThis.fetch = async () => ({
    ok: false,
    status: 401,
    json: async () => ({ code: "AUTH_REQUIRED", message: "A Cognito access token is required." })
  });
  await assert.rejects(async () => makePricingApi(async () => "secret-token").rules(), (error) => {
    assert.equal(error.status, 401);
    assert.equal(error.code, "AUTH_REQUIRED");
    assert.match(error.message, /Cognito access token/);
    assert.doesNotMatch(error.message, /secret-token/);
    return true;
  });
});

test("per-product validation errors from the backend are understandable", async () => {
  globalThis.fetch = async () => ({
    ok: false,
    status: 409,
    json: async () => ({
      code: "PRICE_VALIDATION_FAILED", message: "Some products cannot be priced.",
      errors: [{ product_id: "sample", reason: "No confirmed stock receipt." }]
    })
  });
  await assert.rejects(
    makePricingApi(async () => "access-token").createIndividual("sample", { proposed_price: "50.00", reason: "First price" }),
    /No confirmed stock receipt/
  );
});
