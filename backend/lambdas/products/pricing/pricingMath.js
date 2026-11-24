// PostgreSQL NUMERIC(12,2) prices and NUMERIC(12,4) costs are handled as
// scaled integers. JavaScript floating-point rounding must not approve a
// price that violates the Owner's minimum gross margin.
export const MAX_PRICE_CENTS = 999999999999;

function parseScaled(value, decimals, maximum) {
  const text = typeof value === "string" || typeof value === "number"
    ? String(value).trim() : "";
  if (text.length > 32) return null;
  if (!/^\d+(?:\.\d+)?$/.test(text)) return null;
  const [whole, fraction = ""] = text.split(".");
  if (fraction.length > decimals) return null;
  const units = BigInt(whole) * 10n ** BigInt(decimals) +
    BigInt(fraction.padEnd(decimals, "0"));
  return units <= BigInt(maximum) ? Number(units) : null;
}

export function priceCents(value) {
  return parseScaled(value, 2, MAX_PRICE_CENTS);
}

export function costUnits(value) {
  // NUMERIC(12,4): at most 8 integer digits, 4 fractional digits.
  return parseScaled(value, 4, 999999999999);
}

export function percentBps(value) {
  const result = parseScaled(value, 2, 100000);
  return result;
}

export function money(cents) {
  if (!Number.isSafeInteger(cents) || cents < 0 || cents > MAX_PRICE_CENTS) {
    throw new RangeError("Invalid currency amount");
  }
  return `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, "0")}`;
}

export function minimumPriceCents(cost, minimumBps) {
  if (!Number.isSafeInteger(cost) || cost <= 0 ||
      !Number.isInteger(minimumBps) || minimumBps < 0 || minimumBps >= 10000) {
    return null;
  }
  // Cost in 1/10000 EGP; price in 1/100 EGP.
  const denominator = BigInt(10000 - minimumBps) * 100n;
  const numerator = BigInt(cost) * 10000n;
  const roundedUp = (numerator + denominator - 1n) / denominator;
  return roundedUp <= BigInt(MAX_PRICE_CENTS) ? Number(roundedUp) : null;
}

export function meetsMinimumMargin(proposedCents, cost, minimumBps) {
  if (!Number.isSafeInteger(proposedCents) || proposedCents <= 0 ||
      !Number.isSafeInteger(cost) || cost <= 0 ||
      !Number.isInteger(minimumBps) || minimumBps < 0 || minimumBps >= 10000) {
    return false;
  }
  const price = BigInt(proposedCents) * 100n;
  return (price - BigInt(cost)) * 10000n >= price * BigInt(minimumBps);
}

export function grossMarginPercent(proposedCents, cost) {
  if (!Number.isSafeInteger(proposedCents) || proposedCents <= 0 ||
      !Number.isSafeInteger(cost) || cost < 0) return null;
  const units = proposedCents * 100;
  return (((units - cost) * 100) / units).toFixed(2);
}

export function adjustedPriceCents(currentCents, adjustment) {
  if (!Number.isSafeInteger(currentCents) || currentCents <= 0) return null;
  if (!adjustment || typeof adjustment !== "object" || Array.isArray(adjustment)) return null;
  const { mode, direction, amount } = adjustment;
  if (!["INCREASE", "DECREASE"].includes(direction)) return null;
  let delta;
  if (mode === "PERCENT") {
    const bps = percentBps(amount);
    if (bps === null || bps <= 0 || bps > 100000 ||
        (direction === "DECREASE" && bps >= 10000)) return null;
    const numerator = BigInt(currentCents) * BigInt(bps);
    delta = Number((numerator + 5000n) / 10000n);
  } else if (mode === "FIXED") {
    delta = priceCents(amount);
    if (delta === null || delta <= 0) return null;
  } else return null;
  const proposed = BigInt(currentCents) +
    (direction === "INCREASE" ? BigInt(delta) : -BigInt(delta));
  if (proposed <= 0n || proposed > BigInt(MAX_PRICE_CENTS) ||
      proposed === BigInt(currentCents)) return null;
  return Number(proposed);
}

export function isStaleSnapshot(item, product) {
  return String(item.category_snapshot) !== String(product.category) ||
    String(item.old_price) !== money(priceCents(product.selling_price)) ||
    String(item.price_version_snapshot) !== String(product.price_version) ||
    String(item.stock_version_snapshot) !== String(product.stock_version) ||
    String(item.cost_snapshot) !== Number(product.moving_average_cost).toFixed(4);
}
