import {
  getStockOverview,
  getReplenishmentPlan,
} from "../services/warehouse.service.js";

export async function getWarehouseStock(req, res, next) {
  try {
    const { id } = req.params;

    if (id !== "CENTRAL_WAREHOUSE") {
      return res.status(400).json({
        error: "Only central warehouse is supported by this page",
      });
    }

    const result = await getStockOverview(id);

    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
}

export async function getReplenishment(req, res, next) {
  try {
    const locationCode =
      req.query.locationCode || "CENTRAL_WAREHOUSE";

    if (locationCode !== "CENTRAL_WAREHOUSE") {
      return res.status(400).json({
        error: "Unsupported warehouse location",
      });
    }

    const result = await getReplenishmentPlan(locationCode);

    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
}
