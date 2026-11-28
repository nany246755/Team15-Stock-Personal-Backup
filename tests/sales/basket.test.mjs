import test from 'node:test';
import assert from 'node:assert/strict';
import { basketReducer, basketTotal, emptyBasket, looksLikeCardNumber } from '../../frontend/src/pages/sales/CheckoutPOS/basket.js';
import { formatMoney } from '../../frontend/src/pages/sales/shared/money.js';

const milk = { id: 'p1', name: 'Milk', sellingPrice: '42.50', available: 2 };
const add = (state, product) => basketReducer(state, { type: 'add', product });

test('scanning the same product twice makes one line', () => {
  const state = add(add(emptyBasket, milk), milk);
  assert.equal(state.lines.length, 1);
  assert.equal(state.lines[0].quantity, 2);
});

test('cannot add more than the shop has available', () => {
  const state = add(add(add(emptyBasket, milk), milk), milk);
  assert.equal(state.lines[0].quantity, 2);
  assert.match(state.notice, /Only 2 of Milk/);
});

test('out-of-stock product is not added', () => {
  const state = add(emptyBasket, { ...milk, available: 0 });
  assert.deepEqual(state.lines, []);
  assert.match(state.notice, /out of stock/);
});

test('zero, negative and fractional quantities are ignored', () => {
  const start = add(emptyBasket, milk);
  for (const quantity of [0, -1, 1.5, NaN]) {
    assert.equal(basketReducer(start, { type: 'setQuantity', id: 'p1', quantity }), start);
  }
});

test('removing a line empties the basket', () => {
  assert.deepEqual(basketReducer(add(emptyBasket, milk), { type: 'remove', id: 'p1' }).lines, []);
});

test('totals are exact', () => {
  const lines = [
    { sellingPrice: '0.10', quantity: 1 },
    { sellingPrice: '0.20', quantity: 1 },
    { sellingPrice: '89.95', quantity: 3 },
  ];
  assert.equal(basketTotal(lines), 27015);
  assert.equal(formatMoney(27015), 'EGP 270.15');
  assert.equal(formatMoney(1234500), 'EGP 12,345.00');
});

test('a card number is recognised, a short approval code is not', () => {
  assert.equal(looksLikeCardNumber('4111 1111 1111 1111'), true);
  assert.equal(looksLikeCardNumber('APPR-004821'), false);
});

test('adding several at once respects the stock limit', () => {
  assert.equal(basketReducer(emptyBasket, { type: 'add', product: milk, quantity: 2 }).lines[0].quantity, 2);
  assert.deepEqual(basketReducer(emptyBasket, { type: 'add', product: milk, quantity: 3 }).lines, []);
});

test('a cleared basket can be restored', () => {
  const { lines } = add(emptyBasket, milk);
  assert.deepEqual(basketReducer(emptyBasket, { type: 'restore', lines }).lines, lines);
});

test('a price the backend refused is replaced in the basket before paying again', () => {
  const start = { lines: [{ id: 'a', sellingPrice: '10.00', quantity: 2 }, { id: 'b', sellingPrice: '5.00', quantity: 1 }], notice: '', lastId: 'b' };
  const after = basketReducer(start, { type: 'reprice', prices: [{ productId: 'a', unitPrice: '12.00', name: 'A' }] });
  assert.deepEqual(after.lines.map(({ id, sellingPrice }) => [id, sellingPrice]), [['a', '12.00'], ['b', '5.00']]);
  assert.equal(basketTotal(after.lines), 2900);
});
