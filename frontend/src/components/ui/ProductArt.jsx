import { pictureKey } from './productPicture.js';

// Shared by every team page. A drawing for each product: the products table has no image column.
// Use: <ProductArt name={product.name} category={product.category} />. The name is matched first
// (laptop, phone, mouse, shampoo, soap…), then the category. Anything unknown gets a plain box.
const household = ['#e2f4f6', <>
  <path d="M20 5h12v6l-4 1v6h-8v-7l-6 2v-4z" fill="#14213d" /><path d="M18 18h12c4 4 5 8 5 12v10a3 3 0 0 1-3 3H16a3 3 0 0 1-3-3V30c0-4 1-8 5-12" fill="#3aa3b0" />
  <path d="M17 27h14v9H17z" fill="#fff" />
</>];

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
  Household: household,
  detergent: household,
  laptop: ['#e7ecf7', <>
    <path d="M10 11h28a2 2 0 0 1 2 2v19H8V13a2 2 0 0 1 2-2z" fill="#14213d" /><path d="M11 14h26v15H11z" fill="#7fb2f0" />
    <path d="M14 18h12M14 22h8" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
    <path d="M4 32h40l-3 5H7z" fill="#a9b3c6" /><path d="M20 32h8v1.5h-8z" fill="#7a869c" />
  </>],
  phone: ['#ede7fb', <>
    <rect x="15" y="5" width="18" height="38" rx="4" fill="#14213d" /><rect x="17.5" y="9" width="13" height="27" rx="1.5" fill="#9d8cf2" />
    <path d="M20 14h8M20 18h5" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" /><circle cx="24" cy="39.5" r="1.6" fill="#fca311" />
  </>],
  mouse: ['#eef1f6', <>
    <path d="M24 7c-7 0-11 6-11 13v9c0 7 5 12 11 12s11-5 11-12v-9c0-7-4-13-11-13z" fill="#cfd6e2" stroke="#14213d" strokeWidth="1.5" />
    <path d="M24 7v12M13 19h22" stroke="#14213d" strokeWidth="1.5" /><rect x="22.5" y="11" width="3" height="5" rx="1.5" fill="#fca311" />
  </>],
  notebook: ['#fff0d6', <>
    <rect x="12" y="6" width="25" height="36" rx="2" fill="#fca311" /><path d="M12 6h5v36h-5z" fill="#14213d" />
    <path d="M22 14h11M22 19h11M22 24h7" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
  </>],
  shampoo: ['#fde8f3', <>
    <path d="M20 4h8v6h-8z" fill="#14213d" /><path d="M18 10h12l2 4v26a3 3 0 0 1-3 3H19a3 3 0 0 1-3-3V14z" fill="#e07fb0" />
    <path d="M17 22h14v10H17z" fill="#fff" /><path d="M20 27h8" stroke="#e07fb0" strokeWidth="2" strokeLinecap="round" />
  </>],
  soap: ['#e8f3ee', <>
    <rect x="8" y="17" width="32" height="20" rx="8" fill="#5fae86" stroke="#14213d" strokeWidth="1.5" />
    <path d="M15 24c3-2 6-2 9 0" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
    <circle cx="33" cy="11" r="3" fill="#bfe3d0" /><circle cx="39" cy="7" r="2" fill="#bfe3d0" />
  </>],
};
const fallback = ['#eef1f6', <>
  <path d="m24 6 17 8v20l-17 8-17-8V14z" fill="#d9a05b" /><path d="m7 14 17 8 17-8M24 22v20" stroke="#14213d" strokeWidth="1.5" />
</>];

export default function ProductArt({ category, name, className = 'size-14' }) {
  const [background, drawing] = art[pictureKey(name, category)] ?? fallback;
  return (
    <span className={`grid shrink-0 place-items-center rounded-xl ${className}`} style={{ background }}>
      <svg viewBox="0 0 48 48" className="size-4/5" fill="none" aria-hidden="true">{drawing}</svg>
    </span>
  );
}
