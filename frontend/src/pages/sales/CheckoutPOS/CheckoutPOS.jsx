import { useEffect, useReducer, useRef, useState } from 'react';
import { useSalesApi } from '../../../hooks/useSalesApi.js';
import { basketReducer, basketTotal, emptyBasket } from './basket.js';
import { formatMoney } from '../shared/money.js';
import Icon from '../../../components/ui/Icon.jsx';
import PageTitle from '../shared/PageTitle.jsx';
import OrderSummary from './OrderSummary.jsx';
import PaymentDialog from './PaymentDialog.jsx';
import ProductList from './ProductList.jsx';

// Keeps the cart when the cashier visits another page and comes back.
let savedBasket = emptyBasket;

const field = 'h-14 w-full rounded-xl border-2 bg-white pr-4 pl-14 text-lg placeholder:text-muted focus:border-midnight disabled:opacity-50';
const fieldIcon = 'pointer-events-none absolute top-1/2 left-4 size-7 -translate-y-1/2';

export default function CheckoutPOS() {
  const salesApi = useSalesApi();
  const [basket, dispatch] = useReducer(basketReducer, savedBasket);
  const [barcode, setBarcode] = useState('');
  const [scanning, setScanning] = useState(false);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [reload, setReload] = useState(0);
  const [undoLines, setUndoLines] = useState(null);
  const [hold, setHold] = useState(null);
  const [sale, setSale] = useState(null);
  const [busy, setBusy] = useState(false);
  const scanInput = useRef(null);
  const reserveRequestId = useRef('');

  useEffect(() => {
    savedBasket = { ...basket, notice: '' };
  }, [basket]);

  // A changed basket, or an ended hold, is a new request. A retry of the same basket keeps its ID.
  useEffect(() => {
    if (!hold) reserveRequestId.current = crypto.randomUUID();
  }, [basket.lines, hold]);

  useEffect(() => {
    if (!hold && !sale) focusScan();
  }, [hold, sale]);

  // During a hold the list would count this customer's own items as gone, so it refreshes afterwards.
  useEffect(() => {
    if (hold) return undefined;
    let current = true;
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const found = await salesApi.listProducts(query);
        if (!current) return;
        setProducts(found);
        if (!query.trim()) setCategories([...new Set(found.map((product) => product.category))].sort());
      } catch (error) {
        if (current) notify(error.message);
      } finally {
        if (current) setLoading(false);
      }
    }, query ? 150 : 0);
    return () => { current = false; clearTimeout(timer); };
  }, [query, hold, reload, salesApi]);

  // Keep the scanner ready, without opening the keyboard on touch screens.
  function focusScan() {
    // preventScroll: the scanner still types into the box, but the page stays where the cashier is.
    if (window.matchMedia('(pointer: fine)').matches) scanInput.current?.focus({ preventScroll: true });
  }

  const notify = (notice) => dispatch({ type: 'notice', notice });

  function add(product, quantity, event) {
    setUndoLines(null);
    dispatch({ type: 'add', product, quantity });
    if (event.detail > 0) focusScan();
  }

  async function scan(event) {
    event.preventDefault();
    const code = barcode.trim();
    if (!code || scanning) return;
    setScanning(true);
    setBarcode('');
    try {
      const product = await salesApi.findByBarcode(code);
      setUndoLines(null);
      dispatch({ type: 'add', product });
    } catch (error) {
      notify(error.message);
    } finally {
      setScanning(false);
    }
  }

  function clearCart() {
    setUndoLines(basket.lines);
    dispatch({ type: 'clear' });
  }

  function undoClear() {
    dispatch({ type: 'restore', lines: undoLines });
    setUndoLines(null);
  }

  async function run(action) {
    setBusy(true);
    notify('');
    try {
      await action();
    } catch (error) {
      if (error.code === 'RESERVATION_EXPIRED') setHold(null);
      notify(error.message);
      setReload((count) => count + 1);
    } finally {
      setBusy(false);
    }
  }

  const holdItems = () => run(async () => {
    const reservation = await salesApi.createReservation({
      requestId: reserveRequestId.current,
      items: basket.lines.map(({ id, quantity }) => ({ productId: id, quantity })),
    });
    setHold({ ...reservation, checkoutRequestId: crypto.randomUUID() });
  });

  const changeBasket = () => run(async () => {
    await salesApi.releaseReservation(hold.id);
    setHold(null);
  });

  const completeSale = (payment) => run(async () => {
    let completed;
    try {
      completed = await salesApi.checkout({
        requestId: hold.checkoutRequestId,
        reservationId: hold.id,
        ...payment,
        // The backend sells only at the prices the customer saw, so it can refuse a price that changed.
        prices: basket.lines.map(({ id, sellingPrice }) => ({ productId: id, unitPrice: sellingPrice })),
      });
    } catch (error) {
      if (error.code === 'PRICE_CHANGED') dispatch({ type: 'reprice', prices: error.details?.items ?? [] });
      throw error;
    }
    setSale(completed);
    setHold(null);
    setUndoLines(null);
    dispatch({ type: 'clear' });
  });

  // Release too: if this PC's clock runs fast, the server may still be holding the stock.
  const holdExpired = () => run(async () => {
    await salesApi.releaseReservation(hold.id).catch(() => {});
    setHold(null);
    notify('The 10-minute hold ended. Take payment again to continue.');
  });

  const total = formatMoney(basketTotal(basket.lines));
  const count = basket.lines.reduce((sum, line) => sum + line.quantity, 0);
  const shown = category ? products.filter((product) => product.category === category) : products;

  return (
    <div className={count > 0 ? 'max-lg:pb-28' : ''}>
      <div className="sales-grid">
        <main className="grid min-w-0 gap-5">
          <PageTitle icon="cart" title="Checkout">Sell from your shop's stock.</PageTitle>

          <div className="card grid gap-3 p-4 sm:p-5">
            <form onSubmit={scan} className="flex gap-3">
              <div className="relative min-w-0 flex-1">
                <label htmlFor="scan" className="sr-only">Barcode</label>
                <Icon name="barcode" className={fieldIcon} />
                <input id="scan" ref={scanInput} value={barcode} onChange={(event) => setBarcode(event.target.value)}
                  disabled={busy} inputMode="numeric" autoComplete="off" placeholder="Scan or enter barcode" className={`${field} border-marigold`} />
              </div>
              <button disabled={busy || scanning || !barcode.trim()} className="btn-marigold max-sm:px-4">
                <Icon name="scan" /><span className="max-sm:sr-only">Add item</span>
              </button>
            </form>
            <div className="relative">
              <label htmlFor="search" className="sr-only">Product name or SKU</label>
              <Icon name="search" className={`${fieldIcon} text-muted`} />
              <input id="search" type="search" value={query} onChange={(event) => setQuery(event.target.value)}
                disabled={busy} autoComplete="off" placeholder="Search product by name or SKU" className={`${field} border-line`} />
            </div>
            <div role="group" aria-label="Category" className="flex flex-wrap gap-2">
              {['', ...categories].map((name) => (
                <button key={name} type="button" aria-pressed={category === name} onClick={() => setCategory(name)}
                  className="chip">
                  {name || 'All'}
                </button>
              ))}
            </div>
          </div>

          <div role="alert" className="empty:hidden">
            {basket.notice && !hold && (
              <p className="flex items-center gap-3 rounded-xl border border-error/30 bg-white px-5 py-3.5 text-lg font-semibold text-error">
                <Icon name="alert" />{basket.notice}
              </p>
            )}
          </div>

          <ProductList products={shown} loading={loading} query={query.trim()} basketLines={basket.lines} disabled={busy} onAdd={add} />
        </main>

        <OrderSummary
          lines={basket.lines}
          lastId={basket.lastId}
          busy={busy}
          onQuantity={(id, quantity) => dispatch({ type: 'setQuantity', id, quantity })}
          onRemove={(id) => dispatch({ type: 'remove', id })}
          onClear={clearCart}
          onUndoClear={undoLines && undoClear}
          onPay={holdItems}
        />
      </div>

      {count > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-10 flex items-center gap-4 border-t border-white/20 bg-midnight px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] text-white lg:hidden">
          <a href="#order" className="shrink-0 py-1 leading-tight">
            <span className="block text-xl font-extrabold tabular-nums text-marigold">{total}</span>
            <span className="text-sm underline underline-offset-4">View {count} {count === 1 ? 'item' : 'items'}</span>
          </a>
          <button type="button" className="btn-marigold flex-1" disabled={busy} onClick={holdItems}>{busy ? 'Please wait…' : 'Take payment'}</button>
        </div>
      )}

      {(hold || sale) && (
        <PaymentDialog
          hold={hold}
          sale={sale}
          lines={sale ? sale.items : basket.lines}
          busy={busy}
          notice={basket.notice}
          onComplete={completeSale}
          onChangeBasket={changeBasket}
          onExpire={holdExpired}
          onNewSale={() => setSale(null)}
        />
      )}
    </div>
  );
}
