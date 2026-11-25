// Money is added up in whole piastres: 0.1 + 0.2 is not 0.3 in JavaScript numbers.
export const toCents = (price) => Math.round(Number(price) * 100);

export const formatMoney = (cents) =>
  `EGP ${(cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
