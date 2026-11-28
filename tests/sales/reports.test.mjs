import test from 'node:test';
import assert from 'node:assert/strict';
import * as api from '../../frontend/src/services/salesDemoApi.js';
import {
  addMonths, between, comparisonBounds, getOverview, getProducts, getTrends, monthBounds, summarize, toCsv,
} from '../../frontend/src/services/salesDemoReports.js';
import {
  axisNumber, change, currentMonth, periodLabel, scale, sortRows,
} from '../../frontend/src/pages/sales/ProfitAnalyticsReports/reports.js';

const line = (values) => ({
  kind: 'SALE', at: new Date(2026, 9, 10, 12).toISOString(), shopId: 'MAIN', productId: 'x', quantity: 1,
  unitPrice: '10.00', unitCost: '6.0000', condition: null, ...values,
});
const cents = (value) => Math.round(Number(value) * 100);

test('gross profit uses the saved price and cost', () => {
  const result = summarize([line({ quantity: 3 }), line({ quantity: 2, unitPrice: '12.00', unitCost: '7.5000' })]);
  assert.equal(result.netSales, '54.00');
  assert.equal(result.cost, '33.00');
  assert.equal(result.grossProfit, '21.00');
  assert.equal(result.margin, '38.89');
});

test('four-decimal costs are added up exactly', () => {
  assert.equal(summarize([line({ quantity: 3, unitCost: '0.3333' })]).cost, '1.00');
  assert.equal(summarize(Array.from({ length: 1000 }, () => line({ unitPrice: '0.10', unitCost: '0.0001' }))).grossProfit, '99.90');
});

test('a return takes back its sale price and its saved cost', () => {
  const result = summarize([line({ quantity: 3 }), line({ kind: 'RETURN', condition: 'RESELLABLE' })]);
  assert.equal(result.netSales, '20.00');
  assert.equal(result.cost, '12.00');
  assert.equal(result.grossProfit, '8.00');
  assert.equal(result.damagedCost, '0.00');
});

test('damaged return cost is shown apart', () => {
  const result = summarize([line({ quantity: 3 }), line({ kind: 'RETURN', condition: 'DAMAGED' })]);
  assert.equal(result.grossProfit, '8.00');
  assert.equal(result.damagedCost, '6.00');
});

test('October sale returned in November: October stays, November drops', () => {
  const lines = [line({ quantity: 2 }), line({ kind: 'RETURN', condition: 'RESELLABLE', at: new Date(2026, 10, 3, 9).toISOString() })];
  assert.equal(summarize(between(lines, monthBounds('2026-10'))).grossProfit, '8.00');
  assert.equal(summarize(between(lines, monthBounds('2026-11'))).grossProfit, '-4.00');
});

test('losses and empty months', () => {
  assert.equal(summarize([line({ unitCost: '12.0000' })]).margin, '-20.00');
  const empty = summarize([]);
  assert.equal(empty.grossProfit, '0.00');
  assert.equal(empty.margin, null);
  assert.equal(summarize([line({ unitPrice: '0.00' })]).margin, null);
});

test('months cross a year and include only their own moments', () => {
  assert.equal(addMonths('2026-01', -1), '2025-12');
  assert.equal(addMonths('2025-12', 1), '2026-01');
  const { from, to } = monthBounds('2026-10');
  const edges = [line({ at: from.toISOString() }), line({ at: to.toISOString() })];
  assert.equal(between(edges, { from, to }).length, 1);
});

test('a running month is compared with the same part of the month before', () => {
  const running = comparisonBounds('2026-11', new Date(2026, 10, 22, 18));
  assert.equal(running.from.getTime(), new Date(2026, 9, 1).getTime());
  assert.equal(periodLabel(running), '1–22 Oct');
  assert.equal(periodLabel(comparisonBounds('2026-10', new Date(2026, 10, 22))), '1–30 Sep');
  assert.equal(periodLabel(comparisonBounds('2026-03', new Date(2026, 2, 31, 12))), '1–28 Feb');
});

test('the backend\'s text dates are labelled in the shop\'s timezone', () => {
  // 1 October 00:00 to 28 October 00:00 in Cairo (UTC+3 in October 2026).
  const previous = { from: '2026-09-30T21:00:00.000Z', to: '2026-10-27T21:00:00.000Z' };
  assert.equal(periodLabel(previous, 'Africa/Cairo'), '1–27 Oct');
  assert.equal(periodLabel(previous, 'UTC'), '30–27 Sep', 'the wrong timezone gives the wrong days');
});

test('products and shops add up to the total', async () => {
  const month = currentMonth();
  for (const shopId of ['', 'MAIN', 'S2']) {
    const { summary, shops } = await getOverview({ month, shopId });
    const products = await getProducts({ month, shopId });
    const add = (rows, key) => rows.reduce((sum, row) => sum + cents(row[key]), 0);
    assert.equal(add(products, 'netSales'), cents(summary.netSales));
    assert.ok(Math.abs(add(products, 'grossProfit') - cents(summary.grossProfit)) <= products.length);
    if (!shopId) assert.equal(add(shops.map((shop) => shop.summary), 'netSales'), cents(summary.netSales));
  }
  const trends = await getTrends({ endMonth: month });
  assert.equal(trends.length, 6);
  assert.equal(trends.at(-1).month, month);
  assert.ok(trends.every((row) => Number(row.netSales) > 0));
});

test('a new sale changes the report, and cashiers never receive a cost', async () => {
  const month = currentMonth();
  const before = (await getOverview({ month, shopId: 'MAIN' })).summary;
  const hold = await api.createReservation({ requestId: 'rep-r', items: [{ productId: 'p5', quantity: 1 }] });
  const sale = await api.checkout({ requestId: 'rep-s', reservationId: hold.id, paymentMethod: 'CASH' });
  await api.checkout({ requestId: 'rep-s', reservationId: hold.id, paymentMethod: 'CASH' });
  const after = (await getOverview({ month, shopId: 'MAIN' })).summary;
  assert.equal(cents(after.grossProfit) - cents(before.grossProfit), 6310 - 4415);
  const seen = JSON.stringify([
    sale, await api.listProducts(), await api.findByBarcode('1000000000054'), await api.listSales({ limit: 1000 }),
    await api.getSale(sale.id), await api.listReturns(),
  ]);
  assert.doesNotMatch(seen, /cost/i);
});

test('CSV is safe to open in a spreadsheet', () => {
  const row = { sku: 'A-1', name: '=SUM(A1) "big", pack', unitsSold: 2, unitsReturned: 0, sales: '5.00', returns: '0.00', netSales: '5.00', cost: '9.00', grossProfit: '-4.00', margin: null };
  const [head, body, end] = toCsv('2026-10', 'All shops', [row]).split('\r\n');
  assert.equal(head.split(',').length, 12);
  assert.equal(body, `"2026-10","All shops","A-1","'=SUM(A1) ""big"", pack",2,0,5.00,0.00,5.00,9.00,-4.00,`);
  assert.equal(end, '');
});

test('chart scale, change and sorting', () => {
  assert.deepEqual(scale([0, 9200]).ticks, [0, 2500, 5000, 7500, 10000]);
  const mixed = scale([-300, 900]);
  assert.ok(mixed.min <= -300 && mixed.max >= 900 && mixed.ticks.includes(0));
  assert.ok(scale([0, 0]).max > 0);
  assert.equal(axisNumber(7500, 8000), '7,500');
  assert.equal(axisNumber(7500, 10000), '7.5K');
  assert.equal(change('110', '100'), 10);
  assert.equal(change('5', '0'), null);
  const rows = [{ name: 'B', margin: null }, { name: 'A', margin: '-5' }, { name: 'C', margin: '20' }];
  assert.deepEqual(sortRows(rows, 'margin', true).map((row) => row.name), ['C', 'A', 'B']);
  assert.deepEqual(sortRows(rows, 'name', false).map((row) => row.name), ['A', 'B', 'C']);
});
