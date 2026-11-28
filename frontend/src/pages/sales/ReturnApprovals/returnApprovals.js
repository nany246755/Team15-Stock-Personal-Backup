// How many units an approval puts back on the shelf, and how many it keeps apart as damaged or expired.
export function decisionSummary(items) {
  let restocked = 0;
  let keptApart = 0;
  for (const { condition, quantity } of items) {
    if (condition === 'RESELLABLE') restocked += quantity;
    else keptApart += quantity;
  }
  return { restocked, keptApart };
}
