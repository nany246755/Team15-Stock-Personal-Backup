import {
  getShopStockOverview,
} from "../services/shop.service.js";

export async function getShopStock(req, res, next) {
  try {
    const { shopCode } = req.params;

    const result = await getShopStockOverview(shopCode);

    if (!result) {
      return res.status(404).json({
        error: "Shop not found or inactive",
      });
    }

    return res.status(200).json(result);
  } catch (error) {
    next(error);
  }
}
