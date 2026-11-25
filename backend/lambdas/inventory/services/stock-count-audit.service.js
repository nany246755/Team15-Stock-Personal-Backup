
import {
  findStockCountSummary,
  findStockCounts,
  findInventoryAuditEvents,
  findInventoryMovements,
  findDamagedStockMovements,
  findAuditLocations,
} from "../repositories/stock-count-audit.repository.js";

export function validateAuditBranchCode(branchCode) {
  if (branchCode === undefined) {
    return null;
  }

  if (
    typeof branchCode !== "string" ||
    !/^[A-Z0-9_-]{1,80}$/.test(branchCode)
  ) {
    const error = new Error("Invalid branch code");
    error.statusCode = 400;
    throw error;
  }

  return branchCode;
}

export async function getStockCountAuditOverview(input) {
  const branchCode = validateAuditBranchCode(
    input?.branchCode
  );

  const [
    summary,
    locations,
    counts,
    auditEvents,
    movements,
    damagedMovements,
  ] = await Promise.all([
    findStockCountSummary(branchCode),
    findAuditLocations(),
    findStockCounts(branchCode),
    findInventoryAuditEvents(branchCode),
    findInventoryMovements(branchCode),
    findDamagedStockMovements(branchCode),
  ]);

  return {
    summary,
    selectedBranchCode: branchCode,
    locations,
    counts,
    auditEvents,
    movements,
    damagedMovements,
  };
}
