import { toCents } from '../shared/money.js';

export const basketTotal = (lines) =>
  lines.reduce((sum, line) => sum + toCents(line.sellingPrice) * line.quantity, 0);

export const looksLikeCardNumber = (text) => text.replace(/\D/g, '').length >= 13;

export const emptyBasket = { lines: [], notice: '', lastId: null };

function withQuantity(state, product, quantity) {
  if (!Number.isInteger(quantity) || quantity < 1) return state;
  if (product.available < 1) {
    return { ...state, notice: `${product.name} is out of stock in this shop.` };
  }
  if (quantity > product.available) {
    return { ...state, notice: `Only ${product.available} of ${product.name} left in this shop.` };
  }
  const line = { ...product, quantity };
  const exists = state.lines.some((item) => item.id === product.id);
  return {
    lines: exists
      ? state.lines.map((item) => (item.id === product.id ? line : item))
      : [...state.lines, line],
    notice: '',
    lastId: product.id,
  };
}

export function basketReducer(state, action) {
  switch (action.type) {
    case 'add': {
      const current = state.lines.find((line) => line.id === action.product.id);
      return withQuantity(state, action.product, (current?.quantity ?? 0) + (action.quantity ?? 1));
    }
    case 'setQuantity': {
      const current = state.lines.find((line) => line.id === action.id);
      return current ? withQuantity(state, current, action.quantity) : state;
    }
    case 'remove':
      return { lines: state.lines.filter((line) => line.id !== action.id), notice: '', lastId: null };
    // The backend refused a price that changed: show the new prices before taking payment again.
    case 'reprice': {
      const prices = new Map(action.prices.map(({ productId, unitPrice }) => [productId, unitPrice]));
      return { ...state, lines: state.lines.map((line) => (prices.has(line.id) ? { ...line, sellingPrice: prices.get(line.id) } : line)) };
    }
    case 'notice':
      return { ...state, notice: action.notice };
    case 'restore':
      return { ...emptyBasket, lines: action.lines };
    case 'clear':
      return emptyBasket;
    default:
      throw new Error(`Unknown basket action: ${action.type}`);
  }
}
