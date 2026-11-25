export const DEMAND_WINDOW_DAYS = 30;
export const SAFETY_BUFFER_DAYS = 7;

function validNonNegativeInteger(value) {
  if (
    value === null ||
    value === undefined ||
    value === ""
  ) {
    return null;
  }

  const number = Number(value);

  return Number.isSafeInteger(number) && number >= 0
    ? number
    : null;
}

export function calculateRecommendation(product, demandData) {
  const available = Number(product.available);
  const reorderPoint = Number(product.reorderPoint);

  if (
    !Number.isSafeInteger(available) ||
    available < 0 ||
    !Number.isSafeInteger(reorderPoint) ||
    reorderPoint < 0
  ) {
    throw new Error("Invalid warehouse stock values");
  }

  const salesCount =
    validNonNegativeInteger(
      demandData?.completedSales30Days
    ) ?? 0;

  const unitsSold =
    validNonNegativeInteger(
      demandData?.unitsSold30Days
    ) ?? 0;

  const productLeadTime =
    validNonNegativeInteger(
      demandData?.productLeadTimeDays
    );

  const supplierLeadTime =
    validNonNegativeInteger(
      demandData?.supplierLeadTimeDays
    );

  const leadTimeDays =
    productLeadTime ?? supplierLeadTime;

  const minimumOrderQty =
    validNonNegativeInteger(
      demandData?.minimumOrderQty
    );

  const base = {
    productId: product.id,
    sku: product.sku,
    name: product.name,
    available,
    reorderPoint,
    status: product.status,
    unitsSold30Days: unitsSold,
    completedSales30Days: salesCount,
    leadTimeDays,
    minimumOrderQty,
    suggestedQty: null,
    averageDailyDemand: null,
    targetStock: null,
    planningStatus: null,
  };

  if (leadTimeDays === null) {
    return {
      ...base,
      planningStatus: "MISSING_SUPPLIER_LEAD_TIME",
    };
  }

  if (salesCount === 0) {
    return {
      ...base,
      planningStatus: "INSUFFICIENT_DEMAND_HISTORY",
    };
  }

  if (minimumOrderQty === null || minimumOrderQty < 1) {
    return {
      ...base,
      planningStatus: "MISSING_MIN_ORDER_QTY",
    };
  }

  const averageDailyDemand =
    unitsSold / DEMAND_WINDOW_DAYS;

  const planningDays =
    leadTimeDays + SAFETY_BUFFER_DAYS;

  const expectedDemand = Math.ceil(
    averageDailyDemand * planningDays
  );

  const targetStock = Math.max(
    reorderPoint,
    expectedDemand
  );

  const quantityNeeded = Math.max(
    0,
    targetStock - available
  );

  const suggestedQty =
    Math.ceil(quantityNeeded / minimumOrderQty) *
    minimumOrderQty;

  return {
    ...base,
    averageDailyDemand:
      Number(averageDailyDemand.toFixed(2)),
    targetStock,
    suggestedQty,
    planningStatus: "READY",
  };
}
