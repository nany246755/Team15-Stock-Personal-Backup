// Shared by every team page. A picture for each product category: the products table has no image column.
// Use: <ProductArt category={product.category} />. Unknown categories get a plain box.
const art = {
  Drinks: ['#e3eefc', <>
    <path d="M20 8h8v5l4 7v20a3 3 0 0 1-3 3H19a3 3 0 0 1-3-3V20l4-7z" fill="#7fb2f0" />
    <path d="M16 25h16v10H16z" fill="#fff" /><path d="M16 28h16v4H16z" fill="#14213d" />
    <path d="M19 4h10v5H19z" fill="#14213d" />
  </>],
  Dairy: ['#e8f3ee', <>
    <path d="m15 14 5-8h8l5 8z" fill="#14213d" /><path d="M15 14h18v29H15z" fill="#fff" stroke="#14213d" strokeWidth="1.5" />
    <path d="M15 26c6-5 12 5 18 0v17H15z" fill="#5fae86" /><path d="M20 4h8v3h-8z" fill="#5fae86" />
  </>],
  Bakery: ['#fff0d6', <>
    <path d="M6 22c0-8 8-11 18-11s18 3 18 11c0 3-2 4-3 5v11H9V27c-1-1-3-2-3-5" fill="#d98a3a" />
    <path d="M11 23c0-5 6-8 13-8s13 3 13 8c0 2-2 2-2 4v7H13v-7c0-2-2-2-2-4" fill="#f6cf95" />
    <path d="m18 20 3 6M25 19l3 6" stroke="#d98a3a" strokeWidth="2" strokeLinecap="round" />
  </>],
  Pantry: ['#f3ecfb', <>
    <path d="M14 12h20l3 31H11z" fill="#f7f2e7" stroke="#14213d" strokeWidth="1.5" />
    <path d="M14 12c2-3 3-6 2-8h16c-1 2 0 5 2 8z" fill="#14213d" /><circle cx="24" cy="28" r="7" fill="#fca311" />
    <path d="M24 32v-8m0 3c-2 0-3-1-3-3m3 5c2 0 3-1 3-3" stroke="#14213d" strokeWidth="1.5" strokeLinecap="round" />
  </>],
  Snacks: ['#fde8e6', <>
    <path d="M12 6h24l-2 4 2 28-2 4H14l-2-4 2-28z" fill="#d9443a" /><path d="M12 6h24l-2 4H14zM14 38h20l-2 4H14z" fill="#a52c24" />
    <ellipse cx="24" cy="24" rx="8" ry="6" fill="#fca311" /><path d="M19 24c3-3 7-3 10 0" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" />
  </>],
  Household: ['#e2f4f6', <>
    <path d="M20 5h12v6l-4 1v6h-8v-7l-6 2v-4z" fill="#14213d" /><path d="M18 18h12c4 4 5 8 5 12v10a3 3 0 0 1-3 3H16a3 3 0 0 1-3-3V30c0-4 1-8 5-12" fill="#3aa3b0" />
    <path d="M17 27h14v9H17z" fill="#fff" />
  </>],
};
const fallback = ['#eef1f6', <>
  <path d="m24 6 17 8v20l-17 8-17-8V14z" fill="#d9a05b" /><path d="m7 14 17 8 17-8M24 22v20" stroke="#14213d" strokeWidth="1.5" />
</>];

export default function ProductArt({ category, className = 'size-14' }) {
  const [background, drawing] = art[category] ?? fallback;
  return (
    <span className={`grid shrink-0 place-items-center rounded-xl ${className}`} style={{ background }}>
      <svg viewBox="0 0 48 48" className="size-4/5" fill="none" aria-hidden="true">{drawing}</svg>
    </span>
  );
}
