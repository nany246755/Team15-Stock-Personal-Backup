// shortcut: demo reports, not Neon. The same rules move to the Sales Lambda, which must also check that the user is the Owner.
import { ledger, shops } from './salesDemoApi.js';

const pause = () => new Promise((resolve) => setTimeout(resolve, 250));

// Costs have four decimals in the database, so sums are kept in ten-thousandths until the end.
const exact = (value) => Math.round(Number(value) * 10000);
const cents = (value) => Math.round(value / 100);
const text = (value) => (value / 100).toFixed(2);

// Gross profit = net sales - net cost, always from the price and cost saved with the sale.
export function summarize(lines) {
  const sum = { SALE: 0, RETURN: 0, costSALE: 0, costRETURN: 0, unitsSALE: 0, unitsRETURN: 0, damaged: 0 };
  for (const line of lines) {
    const cost = exact(line.unitCost) * line.quantity;
    sum[line.kind] += exact(line.unitPrice) * line.quantity;
    sum[`cost${line.kind}`] += cost;
    sum[`units${line.kind}`] += line.quantity;
    if (line.kind === 'RETURN' && line.condition !== 'RESELLABLE') sum.damaged += cost;
  }
  const sales = cents(sum.SALE);
  const returned = cents(sum.RETURN);
  const netSales = sales - returned;
  const costSold = cents(sum.costSALE);
  const costReturned = cents(sum.costRETURN);
  const cost = costSold - costReturned;
  const grossProfit = netSales - cost;
  return {
    sales: text(sales),
    returns: text(returned),
    netSales: text(netSales),
    costSold: text(costSold),
    costReturned: text(costReturned),
    cost: text(cost),
    grossProfit: text(grossProfit),
    margin: netSales > 0 ? ((grossProfit / netSales) * 100).toFixed(2) : null,
    unitsSold: sum.unitsSALE,
    unitsReturned: sum.unitsRETURN,
    damagedCost: text(cents(sum.damaged)),
  };
}

const parse = (month) => month.split('-').map(Number);

// shortcut: uses this computer's timezone, agree one shop timezone with the team before the API is built.
export function monthBounds(month) {
  const [year, number] = parse(month);
  return { from: new Date(year, number - 1, 1), to: new Date(year, number, 1) };
}

export function addMonths(month, count) {
  const [year, number] = parse(month);
  const date = new Date(year, number - 1 + count, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

// A month still running is compared with the same part of the month before.
export function comparisonBounds(month, now) {
  const current = monthBounds(month);
  const previous = monthBounds(addMonths(month, -1));
  if (now < current.from || now >= current.to) return previous;
  const sameMoment = new Date(previous.from);
  sameMoment.setDate(now.getDate());
  sameMoment.setHours(now.getHours(), now.getMinutes(), now.getSeconds());
  return { from: previous.from, to: sameMoment < previous.to ? sameMoment : previous.to };
}

export function between(lines, { from, to }, shopId) {
  const start = from.toISOString();
  const end = to.toISOString();
  return lines.filter((line) => line.at >= start && line.at < end && (!shopId || line.shopId === shopId));
}

const groupBy = (lines, key) => Object.groupBy(lines, (line) => line[key]);

// GET /api/sales/reports/overview
export async function getOverview({ month, shopId, now = new Date() }) {
  await pause();
  const lines = between(ledger, monthBounds(month), shopId);
  const compared = comparisonBounds(month, now);
  const byShop = groupBy(between(ledger, monthBounds(month)), 'shopId');
  return {
    summary: summarize(lines),
    previous: { ...compared, summary: summarize(between(ledger, compared, shopId)) },
    shops: shops.map((shop) => ({ ...shop, summary: summarize(byShop[shop.id] ?? []) })),
  };
}

const productRows = (month, shopId) =>
  Object.values(groupBy(between(ledger, monthBounds(month), shopId), 'productId')).map((lines) => {
    const { productId, sku, name, category } = lines[0];
    return { id: productId, sku, name, category, ...summarize(lines) };
  });

// GET /api/sales/reports/products
export async function getProducts({ month, shopId }) {
  await pause();
  return productRows(month, shopId);
}

// GET /api/sales/reports/trends
export async function getTrends({ endMonth, shopId, count = 6 }) {
  await pause();
  return Array.from({ length: count }, (_, index) => {
    const month = addMonths(endMonth, index - count + 1);
    return { month, ...summarize(between(ledger, monthBounds(month), shopId)) };
  });
}

// A name starting with = + - or @ would run as a formula in a spreadsheet.
const cell = (value) => `"${String(value).replace(/^([=+\-@\t\r])/, "'$1").replaceAll('"', '""')}"`;

export function toCsv(month, shopName, rows) {
  const head = ['Month', 'Shop', 'SKU', 'Product', 'Units sold', 'Units returned', 'Sales', 'Returns', 'Net sales', 'Net cost', 'Gross profit', 'Gross margin %'];
  const body = rows.map((row) => [
    cell(month), cell(shopName), cell(row.sku), cell(row.name), row.unitsSold, row.unitsReturned,
    row.sales, row.returns, row.netSales, row.cost, row.grossProfit, row.margin ?? '',
  ]);
  return `${[head.map(cell), ...body].map((row) => row.join(',')).join('\r\n')}\r\n`;
}

// GET /api/sales/reports/export
export async function exportCsv({ month, shopId }) {
  await pause();
  const shopName = shops.find((shop) => shop.id === shopId)?.name ?? 'All shops';
  return toCsv(month, shopName, productRows(month, shopId));
}

export { shops };
