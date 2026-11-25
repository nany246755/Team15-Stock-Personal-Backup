import {
  ArrowRight, Calculator, ClipboardList, Clock3, PackageSearch,
  Search, ShieldCheck, Tags, TrendingUp
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import { usePricingAccess } from "../../../context/PricingAccessContext.jsx";
import { makePricingApi } from "../../../services/pricingApi.js";
import {
  formatMoneyCents, marginPercent, minimumPriceCents,
  parseMargin, parseMoneyCents, parseUnitCostTenThousandths
} from "../shared/pricingMath.js";
import {
  fieldClass, LoadFailure, MissingBackend, PricingPageHeader,
  PricingPreviewNotice, PricingStat
} from "../shared/PricingUi.jsx";
import { usePricingCatalogue } from "../shared/usePricingCatalogue.js";

const egp = (value) => `EGP ${formatMoneyCents(value)}`;

function Detail({ label, value, mono = false }) {
  return (
    <div className="min-w-0 rounded-xl bg-slate-50 px-4 py-3">
      <p className="text-xs font-medium text-brand-muted">{label}</p>
      <p className={`mt-1 break-all text-sm font-semibold text-brand-navy ${mono ? "font-mono" : ""}`}>{value}</p>
    </div>
  );
}

export default function ProductDetailsPricing() {
  const { products, categories, loading, error, refresh } = usePricingCatalogue();
  const { authenticated, role, getAccessToken } = usePricingAccess();
  const api = useMemo(() => makePricingApi(getAccessToken), [getAccessToken]);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [onlyUnpriced, setOnlyUnpriced] = useState(false);
  const [selectedId, setSelectedId] = useState("");
  const [draftPrice, setDraftPrice] = useState("");
  const [demoCost, setDemoCost] = useState("");
  const [demoMin, setDemoMin] = useState("");
  const [demoTarget, setDemoTarget] = useState("");
  const [reason, setReason] = useState("");
  const [ruleMinDraft, setRuleMinDraft] = useState("");
  const [ruleTargetDraft, setRuleTargetDraft] = useState("");
  const [details, setDetails] = useState(null);
  const [history, setHistory] = useState([]);
  const [pricingLoading, setPricingLoading] = useState(false);
  const [pricingError, setPricingError] = useState("");
  const [backendPreview, setBackendPreview] = useState(null);
  const [savedBatch, setSavedBatch] = useState(null);
  const [working, setWorking] = useState(false);
  const [ruleWorking, setRuleWorking] = useState(false);
  const [message, setMessage] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    setDetails(null);
    setHistory([]);
    setBackendPreview(null);
    setSavedBatch(null);
    setPricingError("");
    if (!authenticated || !selectedId) {
      setPricingLoading(false);
      return;
    }
    const controller = new AbortController();
    let current = true;
    setPricingLoading(true);
    Promise.all([
      api.productDetails(selectedId, controller.signal),
      api.priceHistory(selectedId, controller.signal)
    ]).then(([pricing, changes]) => {
      if (!current) return;
      setDetails(pricing);
      setHistory(changes.history ?? []);
    }).catch((cause) => {
      if (current && cause.name !== "AbortError") setPricingError(cause.message);
    }).finally(() => {
      if (current) setPricingLoading(false);
    });
    return () => { current = false; controller.abort(); };
  }, [authenticated, selectedId, api, refreshKey]);

  useEffect(() => {
    if (!products.length) {
      setSelectedId("");
      return;
    }
    setSelectedId((current) => products.some((p) => p.id === current) ? current : products[0].id);
  }, [products]);

  const selected = products.find((product) => product.id === selectedId) ?? null;
  useEffect(() => {
    setDraftPrice(selected ? String(selected.selling_price) : "");
    setDemoCost("");
    setDemoMin("");
    setDemoTarget("");
    setReason("");
    setMessage("");
  }, [selectedId, selected?.selling_price]);

  const matches = useMemo(() => {
    const term = search.trim().toLowerCase();
    return products.filter((product) =>
      (categoryFilter === "ALL" || product.category === categoryFilter) &&
      (!onlyUnpriced || Number(product.selling_price) === 0) &&
      [product.name, product.sku, product.barcode, product.category]
        .some((part) => String(part ?? "").toLowerCase().includes(term))
    );
  }, [products, search, categoryFilter, onlyUnpriced]);

  const currentPrice = selected
    ? parseMoneyCents(details?.product?.selling_price ?? selected.selling_price) : null;
  const proposedPrice = parseMoneyCents(draftPrice);
  const rule = authenticated ? details?.pricing_rule : null;
  useEffect(() => {
    setRuleMinDraft(rule ? String(rule.minimum_margin_percent) : "");
    setRuleTargetDraft(rule ? String(rule.target_margin_percent) : "");
  }, [selectedId, rule?.id, rule?.updated_at]);
  const effectiveCost = authenticated ? details?.product?.moving_average_cost ?? "" : demoCost;
  const effectiveMinimum = authenticated ? rule?.minimum_margin_percent ?? "" : demoMin;
  const effectiveTarget = authenticated ? rule?.target_margin_percent ?? "" : demoTarget;
  const cost = parseUnitCostTenThousandths(effectiveCost);
  const minimumMargin = parseMargin(effectiveMinimum);
  const targetMargin = parseMargin(effectiveTarget);
  const calculatedMargin = marginPercent(proposedPrice, cost);
  const minimumPrice = minimumPriceCents(cost, minimumMargin);
  const targetPrice = minimumPriceCents(cost, targetMargin);
  const policiesValid = minimumMargin !== null && targetMargin !== null && targetMargin >= minimumMargin;
  const meetsMinimum = calculatedMargin !== null && minimumMargin !== null && calculatedMargin + 1e-9 >= minimumMargin;
  const hasDemoEvaluation = cost !== null && policiesValid && proposedPrice !== null && proposedPrice > 0;
  const pendingCount = products.filter((product) => Number(product.selling_price) === 0).length;

  function refreshAll() {
    refresh();
    setRefreshKey((key) => key + 1);
  }

  async function validateWithBackend() {
    if (!authenticated || !selected) return;
    setWorking(true);
    setMessage("");
    setBackendPreview(null);
    try {
      const result = await api.preview({
        items: [{ product_id: selected.id, proposed_price: draftPrice }]
      });
      setBackendPreview(result);
    } catch (cause) {
      setMessage(cause.message);
    } finally {
      setWorking(false);
    }
  }

  async function createDraft() {
    if (!authenticated || !backendPreview?.can_submit || !details?.can_request_price || !selected) return;
    setWorking(true);
    setMessage("");
    try {
      const result = await api.createIndividual(selected.id, {
        proposed_price: draftPrice,
        reason: reason.trim()
      });
      setSavedBatch(result.batch);
      setMessage("Draft saved in Neon. Submit it for Owner review when ready.");
    } catch (cause) {
      setBackendPreview(null);
      setMessage(cause.message);
    } finally {
      setWorking(false);
    }
  }

  async function submitDraft() {
    if (!authenticated || savedBatch?.status !== "DRAFT") return;
    setWorking(true);
    setMessage("");
    try {
      const result = await api.submit(savedBatch.id);
      setSavedBatch(result.batch);
      setMessage("Proposal submitted for Owner approval. The selling price has not changed.");
    } catch (cause) {
      setMessage(cause.message);
    } finally {
      setWorking(false);
    }
  }

  async function saveCategoryRule() {
    if (!authenticated || role !== "OWNER" || !selected || ruleWorking) return;
    const minimum = parseMargin(ruleMinDraft);
    const target = parseMargin(ruleTargetDraft);
    if (minimum === null || target === null || target < minimum) {
      setPricingError("Margins must be between 0 and 99.99%, with target greater than or equal to minimum.");
      return;
    }
    if (!window.confirm(`Update the pricing rule for ALL ${selected.category} products? Existing proposals will need revalidation.`)) return;
    setRuleWorking(true);
    setPricingError("");
    try {
      await api.setRule(selected.category, {
        minimum_margin_percent: ruleMinDraft,
        target_margin_percent: ruleTargetDraft
      });
      setMessage(`Owner rule for ${selected.category} saved. Revalidate prices against the new policy.`);
      refreshAll();
    } catch (cause) {
      setPricingError(cause.message);
    } finally {
      setRuleWorking(false);
    }
  }

  return (
    <main className="space-y-6 text-brand-ink">
      <PricingPageHeader
        eyebrow="Product management / individual pricing"
        title="Product Details & Pricing"
        description="Inspect a product, explore cost-based margins, and prepare a price for the approval workflow."
        onRefresh={refreshAll} loading={loading || pricingLoading}
      />
      <PricingPreviewNotice authenticated={authenticated} />

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Pricing overview">
        <PricingStat label="Active products" value={products.length} accent="border-l-brand-blue" />
        <PricingStat label="Awaiting first price" value={pendingCount} hint="Price is EGP 0.00" accent="border-l-brand-orange" />
        <PricingStat label="Already priced" value={products.length - pendingCount} accent="border-l-brand-teal" />
        <PricingStat label="Active categories" value={categories.length} accent="border-l-brand-purple" />
      </section>

      {error && <LoadFailure message={error} />}

      <div className="grid items-start gap-5 xl:grid-cols-[340px_minmax(0,1fr)]">
        <section className="overflow-hidden rounded-2xl border border-brand-border bg-white shadow-sm" aria-labelledby="product-picker-title">
          <div className="border-b border-brand-border p-5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 id="product-picker-title" className="text-lg font-extrabold text-brand-navy">Choose a product</h2>
                <p className="mt-1 text-xs text-brand-muted">Active catalogue · {matches.length} shown</p>
              </div>
              <PackageSearch size={21} className="text-brand-blue" aria-hidden="true" />
            </div>
            <label className="relative mt-4 block">
              <span className="sr-only">Search products by name, SKU or barcode</span>
              <Search size={17} className="pointer-events-none absolute left-3 top-3 text-slate-400" />
              <input className={`${fieldClass} pl-10`} value={search} onChange={(event) => setSearch(event.target.value)}
                placeholder="Name, SKU or barcode" type="search" />
            </label>
            <label className="mt-3 block text-xs font-semibold text-slate-600">
              Category
              <select className={`mt-1 ${fieldClass}`} value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)}>
                <option value="ALL">All categories</option>
                {categories.map((category) => <option key={category} value={category}>{category}</option>)}
              </select>
            </label>
            <label className="mt-3 flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-600">
              <input type="checkbox" className="h-4 w-4 accent-amber-500" checked={onlyUnpriced}
                onChange={(event) => setOnlyUnpriced(event.target.checked)} />
              Show only unpriced products
            </label>
          </div>
          <div className="max-h-[525px] space-y-1 overflow-y-auto p-2" aria-label="Available products">
            {loading && <p className="p-4 text-sm text-brand-muted">Loading catalogue...</p>}
            {!loading && !error && !matches.length && (
              <p className="p-4 text-sm text-brand-muted">No active products match these filters.</p>
            )}
            {matches.map((product) => {
              const active = selectedId === product.id;
              const pending = Number(product.selling_price) === 0;
              return (
                <button type="button" key={product.id} aria-pressed={active}
                  onClick={() => setSelectedId(product.id)}
                  className={`w-full rounded-xl border p-3 text-left transition ${active ? "border-amber-300 bg-brand-orange-soft" : "border-transparent hover:border-brand-border hover:bg-slate-50"}`}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-brand-navy">{product.name}</p>
                      <p className="mt-1 truncate font-mono text-xs text-brand-muted">{product.sku}</p>
                    </div>
                    <span className={`shrink-0 rounded-full px-2 py-1 text-[10px] font-semibold ${pending ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-800"}`}>
                      {pending ? "Price pending" : "Priced"}
                    </span>
                  </div>
                  <p className="mt-2 text-xs text-slate-500">{product.category} · {egp(parseMoneyCents(product.selling_price))}</p>
                </button>
              );
            })}
          </div>
        </section>

        <div className="min-w-0 space-y-5">
          {!selected ? (
            <div className="flex min-h-[280px] flex-col items-center justify-center rounded-2xl border border-brand-border bg-white p-8 text-center shadow-sm">
              <PackageSearch size={35} className="text-brand-muted" aria-hidden="true" />
              <h2 className="mt-3 text-lg font-bold text-brand-navy">Select a product</h2>
              <p className="mt-1 text-sm text-brand-muted">Choose an active product to inspect its details and prepare a pricing preview.</p>
            </div>
          ) : (
            <>
              <section className="rounded-2xl border border-brand-border bg-white p-5 shadow-sm sm:p-6" aria-labelledby="selected-product-title">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-widest text-brand-muted">Selected product</p>
                    <h2 id="selected-product-title" className="mt-1 text-2xl font-extrabold text-brand-navy">{selected.name}</h2>
                    <p className="mt-1 text-sm text-brand-muted">Shared catalogue information · read only</p>
                  </div>
                  <span className="rounded-full bg-emerald-100 px-3 py-1.5 text-xs font-bold text-emerald-800">Active</span>
                </div>
                <div className="mt-5 grid gap-3 sm:grid-cols-2 2xl:grid-cols-4">
                  <Detail label="SKU" value={selected.sku} mono />
                  <Detail label="Barcode" value={selected.barcode} mono />
                  <Detail label="Category" value={selected.category} />
                  <Detail label="Reorder point" value={selected.reorder_point} />
                </div>
                <div className="mt-4 grid gap-3 sm:grid-cols-3">
                  <div className="rounded-xl border border-blue-100 bg-blue-50 p-4">
                    <p className="text-xs font-semibold text-blue-800">Current selling price</p>
                    <p className="mt-1 text-xl font-extrabold tabular-nums text-brand-navy">{egp(currentPrice)}</p>
                  </div>
                  <div className="rounded-xl border border-dashed border-slate-300 p-4">
                    <p className="text-xs font-semibold text-brand-muted">Moving-average cost</p>
                    <p className="mt-1 text-base font-extrabold text-brand-navy">
                      {authenticated ? (details ? `EGP ${details.product.moving_average_cost}` : "Loading securely...") : "Connect Cognito"}
                    </p>
                  </div>
                  <div className="rounded-xl border border-dashed border-slate-300 p-4">
                    <p className="text-xs font-semibold text-brand-muted">Available stock</p>
                    <p className="mt-1 text-base font-extrabold text-brand-navy">
                      {authenticated ? (details ? details.available_stock : "Loading securely...") : "Connect Cognito"}
                    </p>
                  </div>
                </div>
                {pricingError && <p role="alert" className="mt-3 rounded-xl bg-rose-50 p-3 text-sm text-rose-800">{pricingError}</p>}
                {authenticated && details && !details.product.has_receipt && (
                  <p className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">No confirmed receipt history is recorded for this product. The backend will reject a price proposal until stock receipt and cost are established.</p>
                )}
                {currentPrice === 0 && (
                  <p className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
                    This product has no established price. A confirmed stock receipt and valid cost must come first; sales must remain blocked until pricing is approved.
                  </p>
                )}
              </section>

              <section className="overflow-hidden rounded-2xl border border-brand-border bg-white shadow-sm" aria-labelledby="price-preview-title">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-brand-border p-5 sm:p-6">
                  <div>
                    <div className="flex items-center gap-2 text-brand-orange"><Calculator size={20} aria-hidden="true" /><p className="text-xs font-bold uppercase tracking-widest text-amber-700">{authenticated ? "Server-verified pricing workflow" : "Local calculation only"}</p></div>
                    <h2 id="price-preview-title" className="mt-2 text-xl font-extrabold text-brand-navy">Price & margin preview</h2>
                    <p className="mt-1 text-sm text-brand-muted">{authenticated ? "Owner rules and stock cost are read-only. Validate with the server before creating a draft." : "Experiment with values; nothing is submitted or saved."}</p>
                  </div>
                  <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-800">{authenticated ? "Backend validation required" : "Demo assumptions"}</span>
                </div>
                <div className="grid gap-6 p-5 lg:grid-cols-2 sm:p-6">
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="font-bold text-brand-navy">{authenticated ? "Owner rule and recorded cost" : "Illustrative rule inputs"}</h3>
                      {!authenticated && <button type="button" onClick={() => { setDemoCost("25.00"); setDemoMin("20"); setDemoTarget("30"); }}
                        className="text-xs font-semibold text-brand-blue hover:underline">Fill example numbers</button>
                      }
                    </div>
                    <label className="block text-sm font-semibold text-brand-navy">{authenticated ? "Recorded moving-average cost (EGP)" : "Assumed unit cost (EGP)"}
                      <input className={`mt-1.5 ${fieldClass}`} value={effectiveCost} readOnly={authenticated}
                        onChange={(event) => setDemoCost(event.target.value)}
                        inputMode="decimal" placeholder={authenticated ? "Waiting for backend" : "e.g. 25.1250 — demo only"} />
                    </label>
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1 2xl:grid-cols-2">
                      <label className="block text-sm font-semibold text-brand-navy">Minimum margin (%)
                        <input className={`mt-1.5 ${fieldClass}`} value={effectiveMinimum} readOnly={authenticated}
                          onChange={(event) => setDemoMin(event.target.value)}
                          inputMode="decimal" placeholder={authenticated ? "No active category rule" : "Example only"} />
                      </label>
                      <label className="block text-sm font-semibold text-brand-navy">Target margin (%)
                        <input className={`mt-1.5 ${fieldClass}`} value={effectiveTarget} readOnly={authenticated}
                          onChange={(event) => setDemoTarget(event.target.value)}
                          inputMode="decimal" placeholder={authenticated ? "No active category rule" : "Example only"} />
                      </label>
                    </div>
                    <p className="text-xs leading-5 text-slate-500">{authenticated
                      ? "These values come from Neon through the authenticated pricing API. Only an Owner can update category policy."
                      : "These inputs do not represent the Owner's actual policy or the product's recorded cost. They reset when you choose another product."}</p>
                  </div>
                  <div className="space-y-4">
                    <h3 className="font-bold text-brand-navy">Proposed price</h3>
                    <label className="block text-sm font-semibold text-brand-navy">Draft selling price (EGP)
                      <input className={`mt-1.5 ${fieldClass}`} value={draftPrice} onChange={(event) => { setDraftPrice(event.target.value); setBackendPreview(null); setSavedBatch(null); }}
                        inputMode="decimal" placeholder="0.00" />
                    </label>
                    <label className="block text-sm font-semibold text-brand-navy">Reason for price change
                      <textarea className={`mt-1.5 ${fieldClass} min-h-20 resize-y`} value={reason}
                        onChange={(event) => setReason(event.target.value)} maxLength={500}
                        placeholder={authenticated ? "Required (5–500 characters)" : "Reason will be required for the real pricing workflow"} />
                    </label>
                    <div className="flex flex-wrap gap-2">
                      <button type="button" onClick={() => { setDraftPrice(String(selected.selling_price)); setBackendPreview(null); setSavedBatch(null); }}
                        className="rounded-lg border border-brand-border px-3 py-2 text-xs font-semibold text-brand-navy hover:bg-slate-50">Reset proposed price</button>
                      <Link to="/products/repricing" className="inline-flex items-center gap-1 rounded-lg border border-brand-border px-3 py-2 text-xs font-semibold text-brand-navy hover:bg-slate-50">
                        Bulk repricing <ArrowRight size={13} />
                      </Link>
                    </div>
                  </div>
                </div>
                <div className="border-t border-brand-border bg-slate-50/70 p-5 sm:p-6">
                  <div className="grid gap-3 sm:grid-cols-3">
                    <Detail label={authenticated ? "Minimum permitted price" : "Minimum sample price"} value={egp(minimumPrice)} />
                    <Detail label={authenticated ? "Target price" : "Target sample price"} value={egp(targetPrice)} />
                    <Detail label="Calculated gross margin" value={calculatedMargin === null ? "—" : `${calculatedMargin.toFixed(2)}%`} />
                  </div>
                  <div aria-live="polite" className={`mt-4 rounded-xl p-3 text-sm ${!hasDemoEvaluation ? "bg-blue-50 text-blue-900" : meetsMinimum ? "bg-emerald-50 text-emerald-800" : "bg-rose-50 text-rose-800"}`}>
                    {!hasDemoEvaluation
                      ? authenticated
                        ? "An active category rule, received stock, cost and valid proposed price are required. Server validation is authoritative."
                        : "Enter a valid demo cost, proposed price and minimum/target margins to preview the formula. Target must be at least the minimum."
                      : meetsMinimum
                        ? authenticated
                          ? "The local calculation appears to meet the minimum; validate with the backend before creating a draft."
                          : "This draft meets the illustrative minimum margin. Actual approval still requires real cost, stock and Owner rules from the backend."
                        : authenticated
                          ? "Proposed price is below the current Owner minimum margin."
                          : "This draft is below the illustrative minimum margin. A real request would need to be rejected."}
                  </div>
                  {backendPreview && authenticated && (
                    <p role="status" className={`mt-3 rounded-xl p-3 text-sm ${backendPreview.can_submit ? "bg-emerald-50 text-emerald-800" : "bg-rose-50 text-rose-800"}`}>
                      {backendPreview.can_submit ? "Backend validation passed. A draft can be created." : backendPreview.items?.[0]?.reason || "Backend validation failed."}
                    </p>
                  )}
                  {message && <p role="status" className="mt-3 rounded-xl bg-blue-50 p-3 text-sm text-blue-900">{message}</p>}
                  <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                    <p className="max-w-lg text-xs text-brand-muted">Formula: (selling price − moving-average cost) ÷ selling price × 100.</p>
                    <div className="flex flex-wrap gap-2">
                      <button type="button" onClick={validateWithBackend} disabled={!authenticated || working || pricingLoading || proposedPrice === null || proposedPrice <= 0 || Boolean(savedBatch)}
                        className="rounded-xl border border-brand-border px-4 py-2.5 text-sm font-bold text-brand-navy disabled:cursor-not-allowed disabled:opacity-40">
                        {working ? "Working..." : "Validate with backend"}
                      </button>
                      <button type="button" onClick={createDraft}
                        disabled={!authenticated || working || !details?.can_request_price || !backendPreview?.can_submit || reason.trim().length < 5 || Boolean(savedBatch)}
                        className="rounded-xl bg-brand-orange px-5 py-2.5 text-sm font-bold text-brand-navy disabled:cursor-not-allowed disabled:opacity-50">
                        Create pricing draft
                      </button>
                    </div>
                  </div>
                  {savedBatch && (
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                      <p className="text-sm text-emerald-900"><strong>Batch:</strong> {savedBatch.id.slice(0, 8)}… · <strong>Status:</strong> {savedBatch.status}</p>
                      <button type="button" onClick={submitDraft} disabled={working || savedBatch.status !== "DRAFT"}
                        className="rounded-lg bg-brand-navy px-4 py-2 text-sm font-bold text-white disabled:opacity-50">
                        Submit for Owner approval
                      </button>
                    </div>
                  )}
                </div>
              </section>

              <div className="grid gap-4 lg:grid-cols-2">
                <section className="rounded-2xl border border-brand-border bg-white p-5 shadow-sm">
                  <div className="mb-4 flex items-center gap-2"><ShieldCheck size={19} className="text-brand-teal"/><h2 className="font-bold text-brand-navy">Owner pricing rules</h2></div>
                  {!authenticated ? (
                    <MissingBackend title="Cognito sign-in needed">Category rules are already available from the backend. Sign in to read the official Owner minimum and target margins.</MissingBackend>
                  ) : pricingLoading ? (
                    <p className="text-sm text-brand-muted">Loading category policy...</p>
                  ) : rule ? (
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Detail label="Minimum gross margin" value={`${rule.minimum_margin_percent}%`} />
                      <Detail label="Target gross margin" value={`${rule.target_margin_percent}%`} />
                      <p className="sm:col-span-2 text-xs text-brand-muted">Active category rule for {rule.category}. Only Owners may change it.</p>
                    </div>
                  ) : (
                    <MissingBackend title="No active category rule">An Owner must create a rule for this product's category before any pricing request can pass validation.</MissingBackend>
                  )}
                  {authenticated && role === "OWNER" && !pricingLoading && (
                    <div className="mt-4 space-y-3 border-t border-brand-border pt-4">
                      <p className="text-xs font-bold uppercase tracking-wide text-brand-navy">Owner: set category policy</p>
                      <div className="grid grid-cols-2 gap-3">
                        <label className="text-xs font-semibold text-brand-navy">Minimum %
                          <input className={`mt-1 ${fieldClass}`} inputMode="decimal" value={ruleMinDraft}
                            onChange={(event) => setRuleMinDraft(event.target.value)} placeholder="e.g. 20" />
                        </label>
                        <label className="text-xs font-semibold text-brand-navy">Target %
                          <input className={`mt-1 ${fieldClass}`} inputMode="decimal" value={ruleTargetDraft}
                            onChange={(event) => setRuleTargetDraft(event.target.value)} placeholder="e.g. 30" />
                        </label>
                      </div>
                      <p className="text-xs text-brand-muted">This rule applies to every product in {selected.category}. The server verifies Owner permissions.</p>
                      <button type="button" onClick={saveCategoryRule} disabled={ruleWorking || working}
                        className="rounded-lg bg-brand-navy px-4 py-2 text-xs font-bold text-white disabled:opacity-40">
                        {ruleWorking ? "Saving..." : "Save category rule"}
                      </button>
                    </div>
                  )}
                </section>
                <section className="rounded-2xl border border-brand-border bg-white p-5 shadow-sm">
                  <div className="mb-4 flex items-center gap-2"><Clock3 size={19} className="text-brand-blue"/><h2 className="font-bold text-brand-navy">Price change history</h2></div>
                  {!authenticated ? (
                    <MissingBackend title="Cognito sign-in needed">Applied price changes will be listed here once you sign in.</MissingBackend>
                  ) : pricingLoading ? (
                    <p className="text-sm text-brand-muted">Loading applied price changes...</p>
                  ) : !history.length ? (
                    <p className="text-sm text-brand-muted">No applied price changes recorded for this product.</p>
                  ) : (
                    <ol className="max-h-72 divide-y divide-brand-border overflow-y-auto">
                      {history.map((item) => (
                        <li key={item.id} className="py-3">
                          <p className="text-sm font-bold text-brand-navy">EGP {item.old_price} → EGP {item.new_price}</p>
                          <p className="mt-1 text-xs text-brand-muted">{item.actor_name} · {new Date(item.changed_at).toLocaleString()}</p>
                          <p className="mt-1 text-xs text-slate-600">{item.reason}</p>
                        </li>
                      ))}
                    </ol>
                  )}
                </section>
              </div>
            </>
          )}
        </div>
      </div>
      <footer className="flex flex-wrap items-center gap-2 text-xs text-brand-muted">
        <ClipboardList size={15} /><span>Pricing workflow: cost established</span><ArrowRight size={13} /><span>margin checked</span>
        <ArrowRight size={13} /><span>approval</span><ArrowRight size={13} /><span>price applied</span>
        <TrendingUp size={15} className="ml-auto" /><Tags size={15} />
      </footer>
    </main>
  );
}
