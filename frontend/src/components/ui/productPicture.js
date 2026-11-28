// Which drawing a product gets. The products table has no image column, so the name is read first
// (a laptop and a phone can share the category "Household"), then the category, then a plain box.
// Order matters: "Dish Soap" is a liquid detergent, not a soap bar.
const BY_NAME = [
  ['laptop', /\b(laptop|computer|macbook)\b/],
  ['phone', /\b(phone|mobile|smartphone|iphone)\b/],
  ['mouse', /\bmouse\b/],
  ['shampoo', /\b(shampoo|conditioner)\b/],
  ['detergent', /\b(detergent|dish|cleaner|bleach|spray)\b/],
  ['soap', /\bsoap\b/],
  ['notebook', /\b(notebook|copybook|book)\b/],
];

const BY_CATEGORY = {
  drinks: 'Drinks', dairy: 'Dairy', bakery: 'Bakery', pantry: 'Pantry', snacks: 'Snacks', household: 'Household',
  electronics: 'laptop', stationery: 'notebook', 'personal care': 'shampoo',
};

export function pictureKey(name, category) {
  const text = String(name ?? '').toLowerCase();
  const found = BY_NAME.find(([, pattern]) => pattern.test(text));
  if (found) return found[0];
  return BY_CATEGORY[String(category ?? '').trim().toLowerCase()] ?? null;
}
