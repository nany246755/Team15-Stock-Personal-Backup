import test from "node:test";
import assert from "node:assert/strict";
import {
  adjustedPriceCents, costUnits, grossMarginPercent, isStaleSnapshot,
  meetsMinimumMargin, minimumPriceCents, money, percentBps, priceCents
} from "../../backend/lambdas/products/pricing/pricingMath.js";
import { evaluatePricingEntry } from "../../backend/lambdas/products/pricing/pricingPolicy.js";

const p = (changes = {}) => ({
  id: "c4d1b980-26e6-4c34-9f3b-a676ace274e1",
  name: "Test shampoo",
  sku: "HOU-001",
  category: "Household",
  active: true,
  selling_price: "50.00",
  moving_average_cost: "25.0000",
  has_receipt: true,
  price_version: "0",
  stock_version: "4",
  ...changes
});
const rule = (changes = {}) => ({
  minimum_margin_percent: "20.00",
  target_margin_percent: "30.00",
  ...changes
});
const entry = (proposedCents = 4000) => ({ product_id: p().id, proposedCents });

test("exact NUMERIC(12,2) money parsing, including input bounds", () => {
  assert.equal(priceCents("50.25"), 5025);
  assert.equal(priceCents("0.00"), 0);
  assert.equal(money(5025), "50.25");
  assert.equal(priceCents("12.345"), null);
  assert.equal(priceCents("-2.00"), null);
  assert.equal(priceCents("10000000000.00"), null);
});

test("unit costs preserve four decimals and PostgreSQL bounds", () => {
  assert.equal(costUnits("12.1234"), 121234);
  assert.equal(costUnits("12.12345"), null);
  assert.equal(costUnits("100000000.0000"), null);
});

test("gross margin uses sales price as denominator, not cost", () => {
  assert.equal(grossMarginPercent(5000, costUnits("25.0000")), "50.00");
  assert.equal(grossMarginPercent(0, costUnits("25.0000")), null);
  assert.equal(grossMarginPercent(5000, costUnits("65.0000")), "-30.00");
});

test("minimum cost-based price is rounded UP to a cent", () => {
  assert.equal(minimumPriceCents(costUnits("25.0000"), percentBps("20.00")), 3125);
  assert.equal(minimumPriceCents(costUnits("1.0001"), percentBps("20.00")), 126);
  assert.equal(meetsMinimumMargin(125, costUnits("1.0001"), 2000), false);
  assert.equal(meetsMinimumMargin(126, costUnits("1.0001"), 2000), true);
});

test("Owner minimum protects exact threshold when price is rounded", () => {
  assert.equal(meetsMinimumMargin(3125, costUnits("25.0000"), 2000), true);
  assert.equal(meetsMinimumMargin(3124, costUnits("25.0000"), 2000), false);
  assert.equal(percentBps("100"), 10000);
  assert.equal(minimumPriceCents(costUnits("25.0000"), 10000), null);
});

test("fixed-amount changes work in integer cents", () => {
  assert.equal(adjustedPriceCents(5000, { mode: "FIXED", direction: "INCREASE", amount: "5.25" }), 5525);
  assert.equal(adjustedPriceCents(5000, { mode: "FIXED", direction: "DECREASE", amount: "5.25" }), 4475);
  assert.equal(adjustedPriceCents(5000, { mode: "FIXED", direction: "DECREASE", amount: "50.00" }), null);
});

test("percentage changes round to cents deterministically", () => {
  assert.equal(adjustedPriceCents(3333, { mode: "PERCENT", direction: "INCREASE", amount: "10" }), 3666);
  assert.equal(adjustedPriceCents(3333, { mode: "PERCENT", direction: "DECREASE", amount: "10" }), 3000);
  assert.equal(adjustedPriceCents(100, { mode: "PERCENT", direction: "DECREASE", amount: "100" }), null);
});

test("zero-priced products cannot use automatic bulk adjustments", () => {
  assert.equal(adjustedPriceCents(0, { mode: "PERCENT", direction: "INCREASE", amount: "10" }), null);
});

test("adjustments that round to no price change are blocked", () => {
  assert.equal(adjustedPriceCents(100, { mode: "PERCENT", direction: "INCREASE", amount: "0.01" }), null);
});

test("a matching product and valid rule produce a reviewed proposal", () => {
  const result = evaluatePricingEntry(entry(), p(), rule());
  assert.equal(result.valid, true);
  assert.equal(result.old_price, "50.00");
  assert.equal(result.proposed_price, "40.00");
  assert.equal(result.minimum_price, "31.25");
  assert.equal(result.gross_margin_percent, "37.50");
  assert.equal(result.stock_version_snapshot, "4");
});

test("an existing product with zero price can receive an initial explicit price after receipt", () => {
  assert.equal(evaluatePricingEntry(entry(4000), p({ selling_price: "0.00" }), rule()).valid, true);
});

test("a missing product must not be priced", () => {
  assert.equal(evaluatePricingEntry(entry(), null, rule()).valid, false);
});

test("unreceipted stock, unknown cost and zero cost are blocked", () => {
  assert.equal(evaluatePricingEntry(entry(), p({ has_receipt: false }), rule()).valid, false);
  assert.equal(evaluatePricingEntry(entry(), p({ moving_average_cost: "0.0000" }), rule()).valid, false);
  assert.equal(evaluatePricingEntry(entry(), p({ moving_average_cost: "invalid" }), rule()).valid, false);
});

test("missing rules, archived product and below-minimum prices are blocked", () => {
  assert.equal(evaluatePricingEntry(entry(), p(), null).valid, false);
  assert.equal(evaluatePricingEntry(entry(), p({ active: false }), rule()).valid, false);
  assert.equal(evaluatePricingEntry(entry(3000), p(), rule()).valid, false);
});

test("a no-op price adjustment is not a valid repricing proposal", () => {
  assert.equal(evaluatePricingEntry(entry(5000), p(), rule()).valid, false);
});

test("stale versions, prices and cost prevent delayed batch application", () => {
  const row = evaluatePricingEntry(entry(), p(), rule());
  assert.equal(isStaleSnapshot(row, p()), false);
  assert.equal(isStaleSnapshot(row, p({ selling_price: "51.00" })), true);
  assert.equal(isStaleSnapshot(row, p({ price_version: "1" })), true);
  assert.equal(isStaleSnapshot(row, p({ stock_version: "5" })), true);
  assert.equal(isStaleSnapshot(row, p({ moving_average_cost: "26.0000" })), true);
  assert.equal(isStaleSnapshot(row, p({ category: "Dairy" })), true);
});

test("a proposed price may be below the target, but never below minimum", () => {
  const result = evaluatePricingEntry(entry(3200), p(), rule({ target_margin_percent: "40.00" }));
  assert.equal(result.valid, true);
});
