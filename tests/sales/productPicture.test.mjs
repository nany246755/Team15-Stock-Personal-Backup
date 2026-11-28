import test from 'node:test';
import assert from 'node:assert/strict';
import { pictureKey } from '../../frontend/src/components/ui/productPicture.js';

test('the product name chooses the picture, even when every category is "Household"', () => {
  const names = ['LAPTOP', 'phone', 'Mouse', 'Shampoo', 'Detergent', 'Soap', 'Notebook', 'Replenishment Notebook', 'Nany Test Dish Soap 250ml'];
  assert.deepEqual(names.map((name) => pictureKey(name, 'Household')),
    ['laptop', 'phone', 'mouse', 'shampoo', 'detergent', 'soap', 'notebook', 'notebook', 'detergent']);
});

test('without a matching name, the category decides, and anything unknown gets the plain box', () => {
  assert.equal(pictureKey('Full cream milk 1 L', 'Dairy'), 'Dairy');
  assert.equal(pictureKey('White bread', 'bakery'), 'Bakery', 'any letter case');
  assert.equal(pictureKey('Charger', 'Electronics'), 'laptop');
  assert.equal(pictureKey('Stapler', 'Office'), null);
  assert.equal(pictureKey(undefined, undefined), null);
  assert.equal(pictureKey('Smartphone case', ''), 'phone');
  assert.equal(pictureKey('Mousetrap', ''), null, 'whole words only');
});
