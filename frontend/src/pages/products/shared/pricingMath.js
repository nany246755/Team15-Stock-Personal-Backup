// Frontend-only preview helpers. The backend must recalculate and validate
// every price and margin using authoritative stock costs and Owner rules.

export function parseMoneyCents(value) {
  const text = typeof value === "number" || typeof value === "string"
    ? String(value).trim()
    : "";

  if (!/^\d+(?:\.\d{1,2})?$/.test(text)) return null;
  const [whole, fraction = ""] = text.split(".");
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return Number.isSafeInteger(cents) && cents <= 999999999999 ? cents : null;
}

export function formatMoneyCents(cents) {
  if (cents === null || !Number.isFinite(cents)) return "—";
  return (cents / 100).toLocaleString("en-EG", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

// The database stores moving_average_cost with four decimals; preserve that
// precision in local previews instead of truncating it to cents.
export function parseUnitCostTenThousandths(value) {
  const text = typeof value === "number" || typeof value === "string"
    ? String(value).trim()
    : "";
  if (!/^\d+(?:\.\d{1,4})?$/.test(text)) return null;
  const [whole, fraction = ""] = text.split(".");
  const units = Number(whole) * 10000 + Number(fraction.padEnd(4, "0"));
  return Number.isSafeInteger(units) && units <= 99999999999999 ? units : null;
}

export function marginPercent(priceCents, costTenThousandths) {
  if (priceCents === null || costTenThousandths === null || priceCents <= 0) return null;
  const priceTenThousandths = priceCents * 100;
  return ((priceTenThousandths - costTenThousandths) / priceTenThousandths) * 100;
}

export function parseMargin(value) {
  const text = typeof value === "number" || typeof value === "string"
    ? String(value).trim()
    : "";
  if (!/^\d+(?:\.\d{1,2})?$/.test(text)) return null;
  const margin = Number(text);
  return margin >= 0 && margin < 100 ? margin : null;
}

export function minimumPriceCents(costTenThousandths, margin) {
  if (costTenThousandths === null || margin === null) return null;
  // Calculate minimum selling price so (price - cost) / price >= margin.
  const floor = costTenThousandths / (100 * (1 - margin / 100));
  const minimum = Math.ceil(floor - 1e-9);
  return Number.isSafeInteger(minimum) && minimum <= 999999999999 ? minimum : null;
}

export function previewAdjustedPrice(currentCents, mode, direction, amountText) {
  if (currentCents === null || currentCents <= 0) {
    return { valid: false, reason: "Product needs an established positive price." };
  }
  let delta;
  if (mode === "PERCENT") {
    const rate = Number(amountText);
    if (!/^\d+(?:\.\d{1,2})?$/.test(String(amountText).trim()) ||
        !Number.isFinite(rate) || rate <= 0 || rate > 1000 ||
        (direction === "DECREASE" && rate >= 100)) {
      return { valid: false, reason: "Enter a valid percentage (greater than 0 and below 100 for decreases)." };
    }
    delta = Math.round(currentCents * rate / 100);
  } else if (mode === "FIXED") {
    delta = parseMoneyCents(amountText);
    if (delta === null || delta <= 0) {
      return { valid: false, reason: "Enter a positive fixed amount with up to 2 decimal places." };
    }
  } else {
    return { valid: false, reason: "Unknown adjustment method." };
  }

  const proposed = currentCents + (direction === "DECREASE" ? -delta : delta);
  if (!Number.isSafeInteger(proposed) || proposed <= 0 || proposed > 999999999999) {
    return { valid: false, reason: "Proposed price must be greater than zero and within the allowed range." };
  }
  return { valid: true, proposedCents: proposed, deltaCents: proposed - currentCents };
}
