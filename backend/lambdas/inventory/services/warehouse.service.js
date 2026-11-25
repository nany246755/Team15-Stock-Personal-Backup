import {findWarehouseProducts,findReplenishmentInputs,} from "../repositories/warehouse.repository.js";
import {calculateRecommendation,DEMAND_WINDOW_DAYS,SAFETY_BUFFER_DAYS,} from "./replenishment.calculator.js";


function getAvailableStock(product) {
  return product.onHand - product.reserved;
}

function getStockStatus(product) {
  const available = getAvailableStock(product);

  if (available <= 0) return "Out of Stock";
  if (available <= product.reorderPoint) return "Low Stock";

  return "In Stock";
}

function prepareProduct(product) {
  return {
    ...product,
    available: getAvailableStock(product),
    status: getStockStatus(product),
  };
}

export async function getStockOverview(locationCode) {
  const records = await findWarehouseProducts(locationCode);
  const products = records.map(prepareProduct);

  return {
    locationCode,
    summary: {
      totalProducts: products.length,
      availableUnits: products.reduce(
        (total, p) => total + p.available, 0
      ),
      lowStockCount: products.filter(
        (p) => p.status === "Low Stock"
      ).length,
      outOfStockCount: products.filter(
        (p) => p.status === "Out of Stock"
      ).length,
    },
    products,
  };
}

export async function getReplenishmentPlan(locationCode) {
  const records =
    await findWarehouseProducts(locationCode);

  const products = records
    .map(prepareProduct)
    .filter(
      (product) => product.status !== "In Stock"
    );

  const demandRows = await findReplenishmentInputs(
    products.map((product) => product.id)
  );

  const demandByProduct = new Map(
    demandRows.map((row) => [
      row.productId,
      row,
    ])
  );

  const recommendations = products.map((product) =>
    calculateRecommendation(
      product,
      demandByProduct.get(product.id)
    )
  );

  const readyCount = recommendations.filter(
    (item) => item.planningStatus === "READY"
  ).length;

  return {
    locationCode,
    calculationStatus:
      readyCount === recommendations.length
        ? "CALCULATED"
        : "PARTIAL_DATA",
    demandWindowDays: DEMAND_WINDOW_DAYS,
    safetyBufferDays: SAFETY_BUFFER_DAYS,
    message:
      "Replenishment considers reorder points, " +
      "completed sales demand, supplier lead time " +
      "and minimum order quantities.",
    recommendations,
  };
}
