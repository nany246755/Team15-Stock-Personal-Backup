import {
  adjustedPriceCents, costUnits, grossMarginPercent, meetsMinimumMargin,
  minimumPriceCents, money, percentBps, priceCents
} from "./pricingMath.js";

// Pure policy evaluation: testable without a database or Cognito connection.
export function evaluatePricingEntry(entry, product, rule, adjustment = null) {
  if (!product) return { product_id: entry.product_id, valid: false, reason: "Product not found." };

  const oldCents = priceCents(product.selling_price);
  const cost = costUnits(product.moving_average_cost);
  const minBps = rule ? percentBps(rule.minimum_margin_percent) : null;
  const targetBps = rule ? percentBps(rule.target_margin_percent) : null;
  const proposed = adjustment
    ? adjustedPriceCents(oldCents, adjustment) : entry.proposedCents;
  const floor = cost !== null && minBps !== null ? minimumPriceCents(cost, minBps) : null;

  const item = {
    product_id: product.id,
    name: product.name,
    sku: product.sku,
    category: product.category,
    old_price: oldCents === null ? null : money(oldCents),
    proposed_price: proposed === null ? null : money(proposed),
    cost_snapshot: product.moving_average_cost,
    minimum_margin_percent: rule?.minimum_margin_percent ?? null,
    target_margin_percent: rule?.target_margin_percent ?? null,
    minimum_price: floor === null ? null : money(floor),
    gross_margin_percent: proposed === null ? null : grossMarginPercent(proposed, cost),
    price_version_snapshot: product.price_version,
    stock_version_snapshot: product.stock_version,
    category_snapshot: product.category,
    valid: false,
    reason: null
  };

  if (!product.active) item.reason = "Product is archived.";
  else if (!rule || minBps === null || targetBps === null) item.reason = "Active category pricing rule is missing.";
  else if (!product.has_receipt || cost === null || cost <= 0) item.reason = "A confirmed stock receipt and positive moving-average cost are required.";
  else if (proposed === null || proposed <= 0) item.reason = "Cannot calculate a valid positive proposed price.";
  else if (oldCents === proposed) item.reason = "The proposed price must differ from the current price.";
  else if (!meetsMinimumMargin(proposed, cost, minBps)) item.reason = "Proposed price is below the Owner's minimum gross margin.";
  else item.valid = true;
  return item;
}
