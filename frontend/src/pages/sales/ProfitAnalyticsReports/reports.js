export const currentMonth = (now = new Date()) =>
  `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

const asDate = (month) => {
  const [year, number] = month.split('-').map(Number);
  return new Date(year, number - 1, 1);
};

export const monthName = (month) => asDate(month).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
export const monthShort = (month) => asDate(month).toLocaleDateString('en-US', { month: 'short' });

// "1–27 Oct". The backend sends the dates as text; the days are counted in the shop's timezone.
export function periodLabel({ from, to }, timeZone) {
  const start = new Date(from);
  const last = new Date(new Date(to).getTime() - 1);
  const day = (date) => new Intl.DateTimeFormat('en-US', { day: 'numeric', timeZone }).format(date);
  const month = start.toLocaleDateString('en-US', { month: 'short', timeZone });
  return `${day(start)}–${day(last)} ${month}`;
}

// Change in percent. Null when there is nothing meaningful to compare with.
export function change(now, before) {
  const start = Number(before);
  return start > 0 ? ((Number(now) - start) / start) * 100 : null;
}

// Round, even steps that always include zero.
export function scale(values, steps = 4) {
  const high = Math.max(0, ...values);
  const low = Math.min(0, ...values);
  const rough = (high - low || 1) / steps;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((size) => size * power).find((size) => size >= rough);
  const min = Math.floor(low / step) * step;
  const max = Math.max(Math.ceil(high / step) * step, min + step);
  const ticks = [];
  for (let tick = min; tick <= max + step / 2; tick += step) ticks.push(Number(tick.toFixed(6)));
  return { min, max, ticks };
}

export function axisNumber(value, max) {
  if (max < 10000) return value.toLocaleString('en-US');
  return value === 0 ? '0' : `${(value / 1000).toLocaleString('en-US')}K`;
}

export const metrics = {
  grossProfit: { label: 'Gross profit', unit: 'EGP' },
  netSales: { label: 'Net sales', unit: 'EGP' },
  margin: { label: 'Gross margin', unit: '%' },
};

export const formatPercent = (value) => (value === null ? 'None' : `${Number(value).toFixed(1)}%`);

export function sortRows(rows, key, descending) {
  const value = (row) => (key === 'name' ? row.name : row[key] === null ? -Infinity : Number(row[key]));
  const order = (a, b) => (key === 'name' ? value(a).localeCompare(value(b)) : value(a) - value(b));
  return [...rows].sort((a, b) => (descending ? order(b, a) : order(a, b)) || a.name.localeCompare(b.name));
}
