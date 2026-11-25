
import {
  getStockTransferOverview,
} from "../services/stock-transfer.service.js";

export async function getStockTransfers(req, res, next) {
  try {
    const result = await getStockTransferOverview();
    return res.status(200).json(result);
  } catch (error) {
    next(error);
  }
}
