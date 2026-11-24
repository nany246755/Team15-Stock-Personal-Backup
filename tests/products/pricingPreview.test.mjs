import assert from "node:assert/strict";
import test from "node:test";
import {
  formatMoneyCents, marginPercent, minimumPriceCents, parseMargin,
  parseMoneyCents, parseUnitCostTenThousandths, previewAdjustedPrice
} from "../../frontend/src/pages/products/shared/pricingMath.js";

test("prices accept no more than 2 decimals and reject negative/invalid inputs", () => {
  assert.equal(parseMoneyCents("150.00"), 15000);
  assert.equal(parseMoneyCents("25.5"), 2550);
  assert.equal(parseMoneyCents("0"), 0);
  assert.equal(parseMoneyCents("12.345"), null);
  assert.equal(parseMoneyCents("-1"), null);
  assert.equal(parseMoneyCents("abc"), null);
});

test("cost inputs retain the database's four decimal places", () => {
  assert.equal(parseUnitCostTenThousandths("25.1250"), 251250);
  assert.equal(parseUnitCostTenThousandths("100.0001"), 1000001);
  assert.equal(parseUnitCostTenThousandths("50.12345"), null);
});

test("minimum price uses gross margin, not markup", () => {
  // Cost EGP 100 and minimum gross margin 20% means EGP 125, not 120.
  assert.equal(minimumPriceCents(1000000, 20), 12500);
  assert.equal(minimumPriceCents(1000000, 30), 14286);
  assert.equal(marginPercent(12500, 1000000), 20);
  assert.ok(marginPercent(12000, 1000000) < 20);
});

test("minimum price rounds up to a cent to protect margins", () => {
  assert.equal(minimumPriceCents(1000001, 20), 12501);
  assert.equal(formatMoneyCents(12501), "125.01");
});

test("margin policy bounds are validated", () => {
  assert.equal(parseMargin("20.00"), 20);
  assert.equal(parseMargin("99.99"), 99.99);
  assert.equal(parseMargin("100"), null);
  assert.equal(parseMargin("-1"), null);
});

test("percentage increase and decrease produce rounded cent prices", () => {
  const increase = previewAdjustedPrice(15000, "PERCENT", "INCREASE", "10");
  assert.equal(increase.valid, true);
  assert.equal(increase.proposedCents, 16500);
  const decrease = previewAdjustedPrice(15000, "PERCENT", "DECREASE", "12.5");
  assert.equal(decrease.proposedCents, 13125);
});

test("fixed EGP adjustments use cents", () => {
  const fixed = previewAdjustedPrice(2500, "FIXED", "INCREASE", "2.35");
  assert.equal(fixed.proposedCents, 2735);
  const reduced = previewAdjustedPrice(2500, "FIXED", "DECREASE", "2.35");
  assert.equal(reduced.proposedCents, 2265);
});

test("bulk preview refuses unpriced products and zero/negative proposals", () => {
  assert.equal(previewAdjustedPrice(0, "PERCENT", "INCREASE", "10").valid, false);
  assert.equal(previewAdjustedPrice(1000, "PERCENT", "DECREASE", "100").valid, false);
  assert.equal(previewAdjustedPrice(1000, "FIXED", "DECREASE", "15.00").valid, false);
  assert.equal(previewAdjustedPrice(1000, "PERCENT", "INCREASE", "0").valid, false);
  assert.equal(previewAdjustedPrice(1000, "FIXED", "INCREASE", "-2").valid, false);
});
