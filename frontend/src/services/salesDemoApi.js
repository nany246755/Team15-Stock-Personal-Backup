// shortcut: in-memory demo data, not Neon. Replace with HTTP calls to /api/sales when the Sales Lambda exists.
const HOLD_MS = 10 * 60 * 1000;

const products = [
  { id: 'p1', barcode: '1000000000016', sku: 'DAI-001', name: 'Full cream milk 1 L', category: 'Dairy', sellingPrice: '42.50', onHand: 12, reserved: 2, reorderPoint: 5 },
  { id: 'p2', barcode: '1000000000023', sku: 'BAK-001', name: 'White bread loaf', category: 'Bakery', sellingPrice: '25.00', onHand: 8, reserved: 0, reorderPoint: 4 },
  { id: 'p3', barcode: '1000000000030', sku: 'PAN-001', name: 'Basmati rice 1 kg', category: 'Pantry', sellingPrice: '89.95', onHand: 5, reserved: 4, reorderPoint: 6 },
  { id: 'p4', barcode: '1000000000047', sku: 'PAN-002', name: 'Sunflower oil 800 ml', category: 'Pantry', sellingPrice: '74.00', onHand: 0, reserved: 0, reorderPoint: 6 },
  { id: 'p5', barcode: '1000000000054', sku: 'PAN-003', name: 'Black tea 250 g', category: 'Pantry', sellingPrice: '63.10', onHand: 20, reserved: 0, reorderPoint: 5 },
  { id: 'p6', barcode: '1000000000061', sku: 'PAN-004', name: 'Tomato paste 300 g', category: 'Pantry', sellingPrice: '18.20', onHand: 15, reserved: 0, reorderPoint: 5 },
  { id: 'p7', barcode: '1000000000078', sku: 'DRI-001', name: 'Mineral water 1.5 L', category: 'Drinks', sellingPrice: '10.00', onHand: 48, reserved: 0, reorderPoint: 12 },
  { id: 'p8', barcode: '1000000000085', sku: 'DRI-002', name: 'Orange juice 1 L', category: 'Drinks', sellingPrice: '38.00', onHand: 9, reserved: 0, reorderPoint: 6 },
  { id: 'p9', barcode: '1000000000092', sku: 'DAI-002', name: 'Plain yogurt 105 g', category: 'Dairy', sellingPrice: '8.75', onHand: 30, reserved: 0, reorderPoint: 10 },
  { id: 'p10', barcode: '1000000000108', sku: 'SNA-001', name: 'Salted chips 70 g', category: 'Snacks', sellingPrice: '15.00', onHand: 24, reserved: 0, reorderPoint: 8 },
  { id: 'p11', barcode: '1000000000115', sku: 'SNA-002', name: 'Chocolate biscuits', category: 'Snacks', sellingPrice: '12.50', onHand: 3, reserved: 0, reorderPoint: 8 },
  { id: 'p12', barcode: '1000000000122', sku: 'HOU-001', name: 'Dish soap 600 ml', category: 'Household', sellingPrice: '47.30', onHand: 11, reserved: 0, reorderPoint: 4 },
];
const reservations = new Map();
const sales = new Map();
const cashierName = 'Salma Adel';
const history = demoHistory();
const returns = demoReturns();
const returnsByRequest = new Map();

export const shops = [
  { id: 'MAIN', name: 'Main Branch' },
  { id: 'S2', name: 'Demo Shop 2' },
  { id: 'S3', name: 'Demo Shop 3' },
];

// Costs are kept apart from products and sales, so no cashier request can return them.
const costs = {
  p1: 33.1, p2: 17.25, p3: 66.4, p4: 59.8, p5: 44.15, p6: 12.9, p7: 6.2, p8: 27.5, p9: 6.35, p10: 9.8, p11: 13.1, p12: 35.6,
};
export const ledger = demoLedger();

const pause = () => new Promise((resolve) => setTimeout(resolve, 250));
const find = (id) => products.find((product) => product.id === id);
const fail = (code, message) => Object.assign(new Error(message), { code });

const toPublic = ({ onHand, reserved, ...product }) => ({ ...product, available: onHand - reserved });

function release(reservation, status) {
  if (reservation.status !== 'ACTIVE') return;
  reservation.status = status;
  for (const item of reservation.items) find(item.productId).reserved -= item.quantity;
}

function expireOldHolds() {
  for (const reservation of reservations.values()) {
    if (Date.parse(reservation.expiresAt) <= Date.now()) release(reservation, 'EXPIRED');
  }
}

// Needs Nany's product search and Zeinab's shop stock. A barcode must match exactly.
export async function listProducts(search = '') {
  await pause();
  expireOldHolds();
  const text = search.trim().toLowerCase();
  return products
    .filter(({ name, sku, barcode }) => name.toLowerCase().includes(text) || sku.toLowerCase().includes(text) || barcode === text)
    .map(toPublic);
}

// Needs an exact local barcode lookup, not the Open Food Facts route.
export async function findByBarcode(barcode) {
  await pause();
  expireOldHolds();
  const product = products.find((item) => item.barcode === barcode);
  if (!product) throw fail('NOT_FOUND', `No product has barcode ${barcode}. Search by name instead.`);
  return toPublic(product);
}

// POST /api/sales/reservations
export async function createReservation({ requestId, items }) {
  await pause();
  expireOldHolds();
  if (reservations.has(requestId)) return reservations.get(requestId);
  for (const { productId, quantity } of items) {
    const product = find(productId);
    const available = product.onHand - product.reserved;
    if (quantity > available) {
      throw fail('INSUFFICIENT_STOCK', `Only ${available} of ${product.name} left in this shop. Change the basket and try again.`);
    }
  }
  for (const { productId, quantity } of items) find(productId).reserved += quantity;
  const reservation = {
    id: crypto.randomUUID(),
    status: 'ACTIVE',
    items,
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + HOLD_MS).toISOString(),
  };
  reservations.set(requestId, reservation);
  return reservation;
}

// DELETE /api/sales/reservations/:id
export async function releaseReservation(id) {
  await pause();
  const reservation = [...reservations.values()].find((item) => item.id === id);
  if (reservation) release(reservation, 'RELEASED');
}

// POST /api/sales/checkout
export async function checkout({ requestId, reservationId, paymentMethod, externalPaymentReference }) {
  await pause();
  if (sales.has(requestId)) return sales.get(requestId);
  expireOldHolds();
  const reservation = [...reservations.values()].find((item) => item.id === reservationId);
  if (reservation?.status !== 'ACTIVE') {
    throw fail('RESERVATION_EXPIRED', 'The 10-minute hold ended. Hold the items again to continue.');
  }
  release(reservation, 'COMMITTED');
  const items = reservation.items.map(({ productId, quantity }) => {
    const product = find(productId);
    product.onHand -= quantity;
    return { id: productId, name: product.name, sku: product.sku, category: product.category, sellingPrice: product.sellingPrice, quantity, returnedQuantity: 0, pendingQuantity: 0 };
  });
  const sale = {
    id: crypto.randomUUID(),
    items,
    cashierName,
    paymentMethod,
    externalPaymentReference: externalPaymentReference ?? null,
    completedAt: new Date().toISOString(),
  };
  sales.set(requestId, sale);
  history.unshift(sale);
  ledger.push(...saleLines(sale));
  return sale;
}

// Invented past sales, the same on every load.
function demoHistory() {
  let seed = 15;
  const random = (max) => {
    seed = (seed * 16807) % 2147483647;
    return seed % max;
  };
  const hex = (length) => Array.from({ length }, () => random(16).toString(16)).join('');
  const past = [];
  let time = Date.now() - 25 * 60 * 1000;
  for (let index = 0; index < 64; index += 1) {
    const chosen = [...products].sort(() => random(3) - 1).slice(0, 1 + random(4));
    const isCard = random(5) < 2;
    const older = Date.now() - time > 7 * 24 * 60 * 60 * 1000;
    past.push({
      id: `${hex(8)}-${hex(4)}-4${hex(3)}-8${hex(3)}-${hex(12)}`,
      cashierName: random(3) ? cashierName : 'Omar Hany',
      paymentMethod: isCard ? 'CARD_MACHINE' : 'CASH',
      externalPaymentReference: isCard ? `APPR-${100000 + random(900000)}` : null,
      completedAt: new Date(time).toISOString(),
      items: chosen.map(({ id, sku, name, category, sellingPrice }) => {
        const quantity = 1 + random(3);
        return {
          id, sku, name, category, quantity,
          // The price saved with the sale, not today's price.
          sellingPrice: older && id === 'p1' ? '40.00' : sellingPrice,
          returnedQuantity: index % 9 === 4 ? Math.min(quantity, 1 + random(2)) : 0,
          pendingQuantity: 0,
        };
      }),
    });
    time -= (30 + random(240)) * 60 * 1000;
    // Closed overnight: the next sale back is the evening before.
    if (new Date(time).getHours() < 9) time -= 11 * 60 * 60 * 1000;
  }
  return past;
}

const money = (cents) => (cents / 100).toFixed(2);

// GET /api/sales/  "from" is included, "to" is not.
export async function listSales({ from, to, paymentMethod, search = '', limit = 20 }) {
  await pause();
  const text = search.trim().toLowerCase().replace(/^#/, '');
  const matching = history.filter((sale) =>
    (!from || sale.completedAt >= from)
    && (!to || sale.completedAt < to)
    && (!text
      || sale.id.startsWith(text)
      || sale.externalPaymentReference?.toLowerCase().includes(text)
      || sale.items.some((item) => item.name.toLowerCase().includes(text) || item.sku.toLowerCase().includes(text))));
  const found = matching.filter((sale) => !paymentMethod || sale.paymentMethod === paymentMethod);
  // Cash and card cover both payment types, so the page can show each one's share.
  const totals = { CASH: 0, CARD_MACHINE: 0 };
  let units = 0;
  for (const sale of matching) {
    for (const item of sale.items) {
      totals[sale.paymentMethod] += Math.round(Number(item.sellingPrice) * 100) * item.quantity;
      if (!paymentMethod || sale.paymentMethod === paymentMethod) units += item.quantity;
    }
  }
  return {
    sales: structuredClone(found.slice(0, limit)),
    summary: {
      count: found.length,
      units,
      amount: money(paymentMethod ? totals[paymentMethod] : totals.CASH + totals.CARD_MACHINE),
      cash: money(totals.CASH),
      card: money(totals.CARD_MACHINE),
    },
  };
}

// GET /api/sales/:id
export async function getSale(id) {
  await pause();
  const sale = history.find((item) => item.id === id);
  if (!sale) throw fail('NOT_FOUND', 'This sale is not in this shop. Returns are only accepted where the sale was made.');
  return structuredClone(sale);
}

function demoReturns() {
  const build = (sale, status, items, extra = {}) => ({
    id: `${sale.id.slice(4, 8)}${sale.id.slice(0, 4)}${sale.id.slice(8)}`,
    saleId: sale.id,
    status,
    requestedBy: sale.cashierName,
    requestedAt: new Date(Math.min(Date.parse(sale.completedAt) + 3 * 60 * 60 * 1000, Date.now() - 15 * 60 * 1000)).toISOString(),
    reviewedBy: null,
    reviewedAt: null,
    decisionReason: null,
    items: items.map(([{ id, sku, name, category, sellingPrice }, quantity, condition]) =>
      ({ id, sku, name, category, sellingPrice, quantity, condition })),
    ...extra,
  });
  const reviewed = (sale) => ({
    reviewedBy: 'Shop Owner',
    reviewedAt: new Date(Math.min(Date.parse(sale.completedAt) + 4 * 60 * 60 * 1000, Date.now() - 5 * 60 * 1000)).toISOString(),
  });
  const list = history.filter((sale) => sale.items.some((item) => item.returnedQuantity)).map((sale, index) => {
    const items = sale.items.filter((item) => item.returnedQuantity);
    return build(sale, 'PROCESSED', items.map((item, place) =>
      [item, item.returnedQuantity, (index + place) % 2 ? 'DAMAGED' : 'RESELLABLE']), {
      reason: index % 2 ? 'Package was open' : 'Customer changed their mind', decisionReason: 'Checked with the receipt', ...reviewed(sale),
    });
  });
  for (const [place, condition, reason] of [[2, 'RESELLABLE', 'Wrong item'], [6, 'DAMAGED', 'Damaged or faulty']]) {
    const sale = history[place];
    sale.items[0].pendingQuantity = 1;
    list.push(build(sale, 'PENDING', [[sale.items[0], 1, condition]], { reason }));
  }
  const refused = history[8];
  list.push(build(refused, 'REJECTED', [[refused.items[0], 1, 'RESELLABLE']], {
    reason: 'Customer changed their mind', decisionReason: 'The item was used', ...reviewed(refused),
  }));
  return list.sort((a, b) => b.requestedAt.localeCompare(a.requestedAt));
}

// GET /api/sales/returns
export async function listReturns({ status } = {}) {
  await pause();
  const counts = { PENDING: 0, PROCESSED: 0, REJECTED: 0 };
  for (const item of returns) counts[item.status] += 1;
  return structuredClone({ returns: returns.filter((item) => !status || item.status === status), counts });
}

// POST /api/sales/returns  Stock only changes when the Owner approves, never here.
export async function createReturn({ requestId, saleId, reason, itemsReceived, items }) {
  await pause();
  if (returnsByRequest.has(requestId)) return structuredClone(returnsByRequest.get(requestId));
  const sale = history.find((item) => item.id === saleId);
  if (!sale) throw fail('NOT_FOUND', 'This sale is not in this shop. Returns are only accepted where the sale was made.');
  if (!reason?.trim()) throw fail('VALIDATION_ERROR', 'Write the reason for the return.');
  if (itemsReceived !== true) throw fail('VALIDATION_ERROR', 'Confirm that you have the items.');
  if (!items.length || new Set(items.map((item) => item.saleItemId)).size !== items.length) {
    throw fail('VALIDATION_ERROR', 'Choose each item once.');
  }
  for (const { saleItemId, quantity, condition } of items) {
    const sold = sale.items.find((item) => item.id === saleItemId);
    if (!sold) throw fail('VALIDATION_ERROR', 'An item does not belong to this sale.');
    if (!['RESELLABLE', 'DAMAGED', 'EXPIRED'].includes(condition)) throw fail('VALIDATION_ERROR', `Choose the condition of ${sold.name}.`);
    const left = sold.quantity - sold.returnedQuantity - sold.pendingQuantity;
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > left) {
      throw fail('RETURN_EXCEEDS_SOLD', `Only ${left} of ${sold.name} can still be returned.`);
    }
  }
  const created = {
    id: crypto.randomUUID(),
    saleId,
    status: 'PENDING',
    reason: reason.trim(),
    requestedBy: cashierName,
    requestedAt: new Date().toISOString(),
    reviewedBy: null,
    reviewedAt: null,
    decisionReason: null,
    items: items.map(({ saleItemId, quantity, condition }) => {
      const sold = sale.items.find((item) => item.id === saleItemId);
      sold.pendingQuantity += quantity;
      return { id: sold.id, sku: sold.sku, name: sold.name, category: sold.category, sellingPrice: sold.sellingPrice, quantity, condition };
    }),
  };
  returns.unshift(created);
  returnsByRequest.set(requestId, created);
  return structuredClone(created);
}

// The cost saved with the sale. Older demo sales had lower costs.
function costAt(productId, at) {
  const older = Date.now() - Date.parse(at) > 7 * 24 * 60 * 60 * 1000;
  return (costs[productId] * (older ? 0.97 : 1)).toFixed(4);
}

function saleLines(sale) {
  return sale.items.map(({ id, sku, name, category, sellingPrice, quantity }) => ({
    kind: 'SALE', at: sale.completedAt, shopId: 'MAIN', productId: id, sku, name, category, quantity,
    unitPrice: sellingPrice, unitCost: costAt(id, sale.completedAt), condition: null,
  }));
}

// Every sold and returned line, with the price and cost saved at the time of the sale.
function demoLedger() {
  let seed = 2026;
  const random = (max) => {
    seed = (seed * 16807) % 2147483647;
    return seed % max;
  };
  const lines = history.flatMap(saleLines);
  for (const item of returns.filter(({ status }) => status === 'PROCESSED')) {
    const sale = history.find(({ id }) => id === item.saleId);
    for (const line of item.items) {
      const sold = saleLines(sale).find(({ productId }) => productId === line.id);
      lines.push({ ...sold, kind: 'RETURN', at: item.reviewedAt, quantity: line.quantity, condition: line.condition });
    }
  }
  const oldest = history.at(-1).completedAt;
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth() - 6, 1);
  for (const [place, shop] of shops.entries()) {
    for (let day = new Date(start); day < now; day.setDate(day.getDate() + 1)) {
      const at = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 12).toISOString();
      if (at > now.toISOString() || (shop.id === 'MAIN' && at >= oldest)) break;
      const busy = 3 + ((day.getMonth() * 5 + place * 2) % 4);
      for (let index = 0; index < busy; index += 1) {
        const { id, sku, name, category, sellingPrice } = products[random(products.length)];
        const sold = {
          kind: 'SALE', at, shopId: shop.id, productId: id, sku, name, category, quantity: 2 + random(6),
          unitPrice: sellingPrice, unitCost: costAt(id, at), condition: null,
        };
        lines.push(sold);
        if (random(18) === 0) lines.push({ ...sold, kind: 'RETURN', quantity: 1, condition: random(2) ? 'DAMAGED' : 'RESELLABLE' });
      }
    }
  }
  return lines;
}

// GET /api/dashboard/cashier  The same shape the backend sends.
// In the demo, "my" sales and returns are Salma's; the name and role shown come from the signed-in user.
export async function getCashierDashboard(user) {
  await pause();
  expireOldHolds();
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1);
  const from = start.toISOString();
  const units = (sale, field = 'quantity') => sale.items.reduce((sum, item) => sum + item[field], 0);
  const cents = (sale) => sale.items.reduce((sum, item) => sum + Math.round(Number(item.sellingPrice) * 100) * item.quantity, 0);

  const mine = history.filter((sale) => sale.cashierName === cashierName && sale.completedAt >= from);
  const live = [...reservations.values()]
    .filter((hold) => hold.status === 'ACTIVE' && Date.parse(hold.expiresAt) > Date.now())
    .map(({ id, createdAt, expiresAt, items }) => ({ id, createdAt, expiresAt, itemCount: items.reduce((sum, item) => sum + item.quantity, 0) }))
    .sort((a, b) => a.expiresAt.localeCompare(b.expiresAt));
  const alerts = products.map(toPublic)
    .filter((product) => product.available <= product.reorderPoint)
    .sort((a, b) => a.available - b.available || a.name.localeCompare(b.name))
    .map(({ id, name, sku, available, reorderPoint }) => ({
      productId: id, name, sku, available, reorderPoint, status: available <= 0 ? 'OUT_OF_STOCK' : 'LOW_STOCK',
    }));

  return structuredClone({
    cashier: { id: user?.id ?? 'demo', name: user?.name || cashierName, role: 'CASHIER' },
    shop: shops[0],
    day: { date: `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}-${String(start.getDate()).padStart(2, '0')}`, timezone: 'Africa/Cairo', from, to: end.toISOString() },
    today: {
      salesAmount: money(mine.reduce((sum, sale) => sum + cents(sale), 0)),
      transactions: mine.length,
      returns: returns.filter((item) => item.requestedBy === cashierName && item.status !== 'REJECTED' && item.requestedAt >= from).length,
      activeReservations: live.length,
    },
    reservations: live,
    recentSales: history.slice(0, 5).map((sale) => {
      const returned = units(sale, 'returnedQuantity');
      return {
        id: sale.id,
        completedAt: sale.completedAt,
        cashierName: sale.cashierName,
        itemCount: units(sale),
        total: money(cents(sale)),
        status: returned === 0 ? 'COMPLETED' : returned >= units(sale) ? 'REFUNDED' : 'PARTIALLY_RETURNED',
      };
    }),
    stockAlerts: { totalCount: alerts.length, items: alerts.slice(0, 10) },
  });
}
