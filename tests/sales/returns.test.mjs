import test from 'node:test';
import assert from 'node:assert/strict';
import * as api from '../../frontend/src/services/salesDemoApi.js';
import {
  draftItems, missingStep, outcome, returnable, unitsOf, valueOf,
} from '../../frontend/src/pages/sales/ReturnsManagement/returns.js';

let counter = 0;
async function sell(quantity) {
  counter += 1;
  const hold = await api.createReservation({ requestId: `ret-r${counter}`, items: [{ productId: 'p7', quantity }] });
  return api.checkout({ requestId: `ret-s${counter}`, reservationId: hold.id, paymentMethod: 'CASH' });
}
const request = (sale, quantity, extra = {}) => ({
  requestId: `req-${counter}-${quantity}`,
  saleId: sale.id,
  reason: 'Wrong item',
  itemsReceived: true,
  items: [{ saleItemId: 'p7', quantity, condition: 'RESELLABLE' }],
  ...extra,
});
const waterStock = async () => (await api.findByBarcode('1000000000078')).available;

test('returned and waiting units both reduce what can be returned', () => {
  assert.equal(returnable({ quantity: 5, returnedQuantity: 2, pendingQuantity: 1 }), 2);
});

test('several partial returns can never exceed the quantity sold', async () => {
  const sale = await sell(3);
  await api.createReturn(request(sale, 2));
  await assert.rejects(api.createReturn(request(sale, 2, { requestId: 'again' })), { code: 'RETURN_EXCEEDS_SOLD' });
  await api.createReturn(request(sale, 1));
  await assert.rejects(api.createReturn(request(sale, 1, { requestId: 'last' })), { code: 'RETURN_EXCEEDS_SOLD' });
  assert.equal((await api.getSale(sale.id)).items[0].pendingQuantity, 3);
});

test('a retry creates one return, and requesting never changes stock', async () => {
  const sale = await sell(2);
  const before = await waterStock();
  const first = await api.createReturn(request(sale, 1));
  const second = await api.createReturn(request(sale, 1));
  assert.equal(first.id, second.id);
  assert.equal(first.status, 'PENDING');
  assert.equal((await api.getSale(sale.id)).items[0].pendingQuantity, 1);
  assert.equal(await waterStock(), before);
  assert.equal((await api.listReturns({ status: 'PENDING' })).returns[0].id, first.id);
});

test('bad requests are refused', async () => {
  const sale = await sell(1);
  const bad = async (extra, code = 'VALIDATION_ERROR') =>
    assert.rejects(api.createReturn(request(sale, 1, { requestId: crypto.randomUUID(), ...extra })), { code });
  await bad({ saleId: 'another-shop' }, 'NOT_FOUND');
  await bad({ reason: '  ' });
  await bad({ itemsReceived: false });
  await bad({ items: [] });
  await bad({ items: [{ saleItemId: 'p1', quantity: 1, condition: 'RESELLABLE' }] });
  await bad({ items: [{ saleItemId: 'p7', quantity: 1 }] });
  const line = { saleItemId: 'p7', quantity: 1, condition: 'DAMAGED' };
  await bad({ items: [line, line] });
  for (const quantity of [0, -1, 1.5]) await bad({ items: [{ ...line, quantity }] }, 'RETURN_EXCEEDS_SOLD');
  assert.equal((await api.getSale(sale.id)).items[0].pendingQuantity, 0);
});

test('invented returns agree with the sales they belong to', async () => {
  const { returns, counts } = await api.listReturns();
  assert.equal(returns.length, counts.PENDING + counts.PROCESSED + counts.REJECTED);
  for (const item of returns) {
    const sale = await api.getSale(item.saleId);
    for (const line of item.items) {
      const sold = sale.items.find((entry) => entry.id === line.id);
      assert.ok(sold && returnable(sold) >= 0);
      if (item.status === 'PROCESSED') assert.equal(sold.returnedQuantity, line.quantity);
    }
  }
});

test('the page says what is still missing, in order', () => {
  const sale = { items: [{ id: 'a', name: 'Milk', sellingPrice: '10.10', quantity: 3 }, { id: 'b', name: 'Tea', sellingPrice: '5.00', quantity: 1 }] };
  assert.match(missingStep(draftItems(sale, {}), '', false), /Choose the items/);
  assert.match(missingStep(draftItems(sale, { a: { quantity: 0 } }), '', false), /Choose the items/);
  const items = draftItems(sale, { a: { quantity: 2 } });
  assert.match(missingStep(items, '', false), /condition of Milk/);
  const ready = draftItems(sale, { a: { quantity: 2, condition: 'DAMAGED' } });
  assert.match(missingStep(ready, ' ', false), /reason/);
  assert.match(missingStep(ready, 'Broken', false), /Confirm/);
  assert.equal(missingStep(ready, 'Broken', true), '');
  assert.equal(valueOf(ready), 2020);
  assert.equal(unitsOf(ready), 2);
});

test('damaged items never go back to stock', () => {
  for (const condition of ['DAMAGED', 'EXPIRED']) {
    assert.match(outcome({ condition }, 'PROCESSED'), /Kept apart/);
  }
  assert.match(outcome({ condition: 'RESELLABLE' }, 'PROCESSED'), /Back in stock/);
  assert.match(outcome({ condition: 'RESELLABLE' }, 'REJECTED'), /did not change/);
});
