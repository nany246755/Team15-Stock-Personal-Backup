
import {
  getStockCountAuditOverview,
} from "../services/stock-count-audit.service.js";

export async function getStockCountAudit(
  req,
  res,
  next
) {
  try {
    const result = await getStockCountAuditOverview({
      branchCode: req.query.branchCode,
    });

    return res.status(200).json(result);
  } catch (error) {
    if (error.statusCode === 400) {
      return res.status(400).json({
        error: error.message,
      });
    }

    return next(error);
  }
}
