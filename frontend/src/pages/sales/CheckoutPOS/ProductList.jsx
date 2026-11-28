import { useState } from 'react';
import { formatMoney, toCents } from '../shared/money.js';
import Icon from '../../../components/ui/Icon.jsx';
import ProductArt from '../../../components/ui/ProductArt.jsx';
import Stepper from '../shared/Stepper.jsx';

const columns = '@2xl:grid @2xl:grid-cols-[minmax(0,1fr)_6.5rem_8rem_8rem_6rem] @2xl:items-center @2xl:gap-3';

const Status = ({ dot, text, className }) => (
  <span className={`flex items-center gap-2 font-semibold tabular-nums ${className}`}>
    <span className={`size-2.5 rounded-full ${dot}`} />{text}
  </span>
);

function Stock({ product }) {
  if (product.available < 1) return <Status dot="bg-muted" text="Out of stock" className="text-muted" />;
  if (product.available <= product.reorderPoint) {
    return <Status dot="bg-marigold" text={`Only ${product.available} left`} className="text-midnight" />;
  }
  return <Status dot="bg-stock" text={`${product.available} in stock`} className="text-stock" />;
}

function ProductRow({ product, inBasket, disabled, onAdd }) {
  const [quantity, setQuantity] = useState(1);
  const left = product.available - inBasket;
  const value = Math.min(quantity, Math.max(1, left));
  const unavailable = disabled || left < 1;

  return (
    <li className={`flex flex-wrap items-center gap-x-4 gap-y-3 border-t border-line px-5 py-3.5 ${columns} ${inBasket ? 'bg-marigold-wash' : ''}`}>
      <div className="flex min-w-0 basis-full items-center gap-4">
        <ProductArt name={product.name} category={product.category} className={`size-14 ${product.available < 1 ? 'opacity-50 grayscale' : ''}`} />
        <div className="min-w-0">
          <p className="text-lg leading-snug font-bold">{product.name}</p>
          <p className="text-sm text-muted">
            {product.sku}
            {inBasket > 0 && <span className="ml-2 font-bold text-midnight">{inBasket} in cart</span>}
          </p>
        </div>
      </div>
      <p className="grow text-lg font-bold tabular-nums">{formatMoney(toCents(product.sellingPrice))}</p>
      <Stock product={product} />
      <Stepper name={product.name} value={value} max={left} disabled={unavailable} onChange={setQuantity} />
      <button
        type="button"
        disabled={unavailable}
        aria-label={`Add ${value} ${product.name}`}
        onClick={(event) => { onAdd(product, value, event); setQuantity(1); }}
        className="press flex min-h-11 grow items-center justify-center gap-2 rounded-xl bg-midnight px-4 font-bold text-white not-disabled:hover:bg-midnight-soft disabled:bg-line disabled:text-muted"
      >
        <Icon name="plus" className="size-5" />Add
      </button>
    </li>
  );
}

export default function ProductList({ products, loading, query, basketLines, disabled, onAdd }) {
  const inBasket = (id) => basketLines.find((line) => line.id === id)?.quantity ?? 0;
  return (
    <section aria-label="Products" className="card @container overflow-hidden">
      <div className="flex items-center justify-between px-5 py-4">
        <h2 className="text-2xl font-extrabold">Products</h2>
        <p role="status" className="text-muted">
          {loading ? 'Loading…' : `${products.length} ${products.length === 1 ? 'product' : 'products'} found`}
        </p>
      </div>
      {products.length > 0 && (
        <>
          <div aria-hidden="true" className={`hidden border-t border-line bg-counter px-5 py-3 font-bold ${columns}`}>
            <span>Product</span><span>Price</span><span>Available</span><span className="text-center">Quantity</span><span className="text-center">Action</span>
          </div>
          <ul>
            {products.map((product) => (
              <ProductRow key={product.id} product={product} inBasket={inBasket(product.id)} disabled={disabled} onAdd={onAdd} />
            ))}
          </ul>
        </>
      )}
      {products.length === 0 && !loading && (
        <div className="flex flex-col items-center gap-3 border-t border-line px-6 py-16 text-center">
          <Icon name="search" className="size-12 text-muted" />
          <p className="text-lg font-bold">{query ? `Nothing matches “${query}”` : 'No products in this category'}</p>
          <p className="text-muted">Check the spelling, try the SKU, or choose another category.</p>
        </div>
      )}
    </section>
  );
}
