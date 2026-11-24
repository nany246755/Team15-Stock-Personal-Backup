import test from 'node:test';
import assert from 'node:assert/strict';
import * as api from '../../frontend/src/services/salesDemoApi.js';

const available = async (name) => (await api.listProducts(name))[0].available;

test('a retry does not reserve or sell twice', async () => {
  const before = await available('Black tea');
  const hold = { requestId: 'r1', items: [{ productId: 'p5', quantity: 3 }] };
  const first = await api.createReservation(hold);
  assert.equal((await api.createReservation(hold)).id, first.id);
  const sale = { requestId: 's1', reservationId: first.id, paymentMethod: 'CASH' };
  const firstSale = await api.checkout(sale);
  assert.equal((await api.checkout(sale)).id, firstSale.id);
  assert.equal(await available('Black tea'), before - 3);
});

test('one short item rejects the whole basket', async () => {
  const before = await available('White bread');
  const items = [{ productId: 'p2', quantity: 1 }, { productId: 'p3', quantity: 2 }];
  await assert.rejects(api.createReservation({ requestId: 'r2', items }), { code: 'INSUFFICIENT_STOCK' });
  assert.equal(await available('White bread'), before);
});

test('releasing gives the stock back and blocks checkout', async () => {
  const before = await available('Tomato');
  const hold = await api.createReservation({ requestId: 'r3', items: [{ productId: 'p6', quantity: 4 }] });
  await api.releaseReservation(hold.id);
  assert.equal(await available('Tomato'), before);
  await assert.rejects(
    api.checkout({ requestId: 's3', reservationId: hold.id, paymentMethod: 'CASH' }),
    { code: 'RESERVATION_EXPIRED' },
  );
});

test('a hold cannot be sold after 10 minutes', async (t) => {
  const before = await available('milk');
  const hold = await api.createReservation({ requestId: 'r4', items: [{ productId: 'p1', quantity: 1 }] });
  const later = Date.now() + 10 * 60 * 1000 + 1;
  t.mock.method(Date, 'now', () => later);
  await assert.rejects(
    api.checkout({ requestId: 's4', reservationId: hold.id, paymentMethod: 'CASH' }),
    { code: 'RESERVATION_EXPIRED' },
  );
  assert.equal(await available('milk'), before);
});

test('products are found by name, SKU and exact barcode', async () => {
  assert.equal((await api.listProducts('dri-002'))[0].name, 'Orange juice 1 L');
  assert.equal((await api.findByBarcode('1000000000078')).name, 'Mineral water 1.5 L');
  await assert.rejects(api.findByBarcode('100'), { code: 'NOT_FOUND' });
});
