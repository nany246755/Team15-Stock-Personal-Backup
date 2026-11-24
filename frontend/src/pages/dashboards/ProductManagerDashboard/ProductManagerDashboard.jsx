import { useMemo, useState } from "react";
import {
  ArrowUpRight, Boxes, ClipboardList, FileClock, ListChecks, PackageCheck,
  PackageSearch, Search, ShieldAlert, Tags, TriangleAlert, Truck, Warehouse
} from "lucide-react";
import { Link } from "react-router";
import { useProductDashboard } from "../../../hooks/useProductDashboard.js";
import {
  DEMO_MANAGER_LOCATIONS,
  DEMO_MANAGER_PURCHASE_ORDERS, getProductManagerSnapshot
} from "../shared/dashboardDemoData.js";
import {
  DashboardBadge, DashboardHeading, DashboardKpi, DashboardLink,
  DashboardPanel, DashboardProductStatusNotice, PendingModule
} from "../shared/DashboardUi.jsx";

const fieldClass = "w-full rounded-xl border border-brand-border bg-white px-3.5 py-2.5 text-sm text-brand-ink outline-none focus:border-brand-teal focus:ring-2 focus:ring-teal-100";

function StockBadge({ status }) {
  const tone = status === "Out of stock" ? "red" : status === "Low stock" ? "yellow" : "green";
  return <DashboardBadge tone={tone}>{status}</DashboardBadge>;
}

export default function ProductManagerDashboard() {
  const [locationId, setLocationId] = useState("all");
  const [search, setSearch] = useState("");
  const [onlyAlerts, setOnlyAlerts] = useState(true);
  const products = useProductDashboard();
  const catalogue = products.catalogue;
  const snapshot = useMemo(() => getProductManagerSnapshot(locationId), [locationId]);
  const visibleInventory = useMemo(() => {
    const term = search.trim().toLowerCase();
    return snapshot.inventory.filter((item) =>
      (!onlyAlerts || item.status !== "Healthy") &&
      [item.product, item.sku, item.category, item.location]
        .some((text) => String(text).toLowerCase().includes(term))
    );
  }, [snapshot.inventory, onlyAlerts, search]);

  return (
    <main className="space-y-6 text-brand-ink">
      <DashboardProductStatusNotice status={products.status} error={products.error} />
      <DashboardHeading
        eyebrow="Product management / operational overview"
        title="Keep every shelf ready."
        description="Stay on top of catalogue health, pricing requests, stock risks and incoming supplies across the business."
        role="Product Manager"
        tone="teal"
      >
        {(!products.authenticated || products.role === "OWNER") && (
          <Link to="/dashboard/owner" className="inline-flex items-center gap-2 rounded-xl border border-teal-200 bg-white/90 px-4 py-3 text-xs font-bold text-brand-navy hover:bg-white">
            <Boxes size={16} /> Preview Owner dashboard <ArrowUpRight size={15} />
          </Link>
        )}
      </DashboardHeading>

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-brand-border bg-white p-4 shadow-sm sm:p-5">
        <div><p className="text-sm font-bold text-brand-navy">Your product operations</p><p className="mt-1 text-xs text-brand-muted">The location filter changes the sample stock watchlist—not company-wide catalogue counts.</p></div>
        <label className="flex min-w-[200px] flex-col gap-1 text-xs font-bold text-slate-600">
          Stock location
          <select value={locationId} onChange={(event) => setLocationId(event.target.value)} className={fieldClass}>
            <option value="all">All locations</option>
            {DEMO_MANAGER_LOCATIONS.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}
          </select>
        </label>
      </div>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Product management key performance indicators">
        <DashboardKpi title="Active products" value={catalogue?.activeProducts ?? "—"} caption={`${products.status === "live" ? "Neon · " : products.status === "preview" ? "Sample · " : "Unavailable · "}${catalogue?.categories ?? "—"} active categories · company-wide`} icon={Boxes} accent="blue" />
        <DashboardKpi title="Awaiting first price" value={catalogue?.unpricedProducts ?? "—"} caption={`${products.status === "live" ? "Neon · " : products.status === "preview" ? "Sample · " : "Unavailable · "}Requires receipt, cost and approval before sale`} icon={Tags} accent="amber" />
        <DashboardKpi title="Stock alerts" value={snapshot.lowStockCount} caption={`Sample · ${snapshot.outOfStockCount} out of stock · filtered location`} icon={TriangleAlert} accent="coral" />
        <DashboardKpi title="Incoming orders" value={snapshot.openPurchaseOrders} caption="Sample · open purchasing items · company-wide" icon={Truck} accent="teal" />
      </section>

      <section aria-label="Quick navigation" className="rounded-2xl border border-brand-border bg-white p-5 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><p className="text-lg font-extrabold text-brand-navy">Quick actions</p><p className="mt-1 text-xs text-brand-muted">Continue work in the modules your team has built.</p></div>
          <DashboardBadge tone="blue">3 product pages available</DashboardBadge>
        </div>
        <div className="mt-4 flex flex-wrap gap-2.5">
          <DashboardLink to="/products/catalogue">Manage catalogue</DashboardLink>
          <DashboardLink to="/products/details">Individual pricing</DashboardLink>
          <DashboardLink to="/products/repricing">Create repricing proposal</DashboardLink>
          <PendingModule>Inventory & Reorder</PendingModule>
          <PendingModule>Purchase Orders</PendingModule>
          <PendingModule>Stock Transfers</PendingModule>
        </div>
      </section>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.7fr)_minmax(300px,1fr)]">
        <DashboardPanel title="Stock watchlist" subtitle="Low and unavailable stock by shop · sample figures" icon={Warehouse}>
          <div className="grid gap-3 border-b border-brand-border p-5 md:grid-cols-[minmax(0,1fr)_180px]">
            <label className="relative block">
              <span className="sr-only">Search inventory by product, SKU, category or shop</span>
              <Search size={17} className="pointer-events-none absolute left-3 top-3 text-slate-400" />
              <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} className={`${fieldClass} pl-10`} placeholder="Search products, SKU or shop..." />
            </label>
            <label className="flex cursor-pointer items-center gap-2 rounded-xl bg-slate-50 px-3 text-xs font-bold text-brand-navy">
              <input type="checkbox" checked={onlyAlerts} onChange={(event) => setOnlyAlerts(event.target.checked)} className="h-4 w-4 accent-teal-600" />
              Alerts only
            </label>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[650px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-brand-muted">
                <tr><th className="px-5 py-3.5">Product</th><th className="px-5 py-3.5">Location</th><th className="px-5 py-3.5 text-right">Available</th><th className="px-5 py-3.5 text-right">Reorder at</th><th className="px-5 py-3.5">Status</th></tr>
              </thead>
              <tbody className="divide-y divide-brand-border">
                {visibleInventory.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50">
                    <td className="px-5 py-4"><p className="font-bold text-brand-navy">{item.product}</p><p className="mt-1 font-mono text-[11px] text-brand-muted">{item.sku}</p></td>
                    <td className="px-5 py-4 text-slate-600">{item.location}</td>
                    <td className={`px-5 py-4 text-right font-extrabold tabular-nums ${item.available === 0 ? "text-rose-700" : "text-brand-navy"}`}>{item.available}</td>
                    <td className="px-5 py-4 text-right tabular-nums">{item.reorderPoint}</td>
                    <td className="px-5 py-4"><StockBadge status={item.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!visibleInventory.length && (
              <p className="p-8 text-center text-sm text-brand-muted">No inventory records match your filters. Try all locations or turn off “Alerts only”.</p>
            )}
          </div>
          <p className="border-t border-brand-border px-5 py-3 text-xs text-brand-muted">Available = on hand − reserved. The Inventory Lambda will provide authoritative balances after integration.</p>
        </DashboardPanel>

        <DashboardPanel title="Today's priorities" subtitle="A practical starting point for Product Managers" icon={ListChecks}>
          <div className="space-y-3 p-5">
            <div className="rounded-xl border border-amber-100 bg-amber-50 p-4">
              <div className="flex items-start justify-between gap-3"><Tags size={20} className="shrink-0 text-amber-700" /><DashboardBadge tone="yellow">Pricing</DashboardBadge></div>
              <p className="mt-3 text-sm font-extrabold text-brand-navy">{catalogue?.unpricedProducts ?? "—"} products need a first price</p>
              <p className="mt-1 text-xs leading-5 text-slate-600">Wait for confirmed receipt and positive cost before submitting pricing proposals.</p>
              <div className="mt-3"><DashboardLink to="/products/details" subtle>Open pricing</DashboardLink></div>
            </div>
            <div className="rounded-xl border border-rose-100 bg-rose-50 p-4">
              <div className="flex items-start justify-between gap-3"><ShieldAlert size={20} className="shrink-0 text-rose-700" /><DashboardBadge tone="red">Inventory</DashboardBadge></div>
              <p className="mt-3 text-sm font-extrabold text-brand-navy">{snapshot.lowStockCount} sample stock alerts need attention</p>
              <p className="mt-1 text-xs leading-5 text-slate-600">Review shortages with Zeinab's replenishment and transfer workflows.</p>
              <div className="mt-3"><PendingModule>Replenishment planning</PendingModule></div>
            </div>
            <div className="rounded-xl border border-teal-100 bg-teal-50 p-4">
              <div className="flex items-start justify-between gap-3"><PackageCheck size={20} className="shrink-0 text-teal-700" /><DashboardBadge tone="green">Receiving</DashboardBadge></div>
              <p className="mt-3 text-sm font-extrabold text-brand-navy">{snapshot.openPurchaseOrders} sample orders in progress</p>
              <p className="mt-1 text-xs leading-5 text-slate-600">Receipt and moving-average cost updates belong to the Inventory Lambda.</p>
            </div>
          </div>
        </DashboardPanel>
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <DashboardPanel title="Pricing work queue" subtitle={products.status === "live" ? "Live Neon · repricing drafts and unpriced products" : products.status === "preview" ? "Sample drafts and products needing price review" : "Waiting for live repricing tasks"} icon={FileClock} action={<DashboardLink to="/products/repricing" subtle>Bulk repricing</DashboardLink>}>
          <ul className="divide-y divide-brand-border">
            {products.priceTasks.map((task) => (
              <li key={task.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                <div className="min-w-0 flex-1"><p className="text-sm font-bold text-brand-navy">{task.product}</p><p className="mt-1 text-xs text-brand-muted">{task.sku} · {task.task}</p></div>
                <DashboardBadge tone="yellow">{task.state}</DashboardBadge>
              </li>
            ))}
          </ul>
          {products.priceTasks.length === 0 && <p className="p-6 text-sm text-brand-muted">{products.status === "live" ? "No pricing tasks requiring attention." : "Pricing tasks will appear when the Products Lambda is connected."}</p>}
          <div className="border-t border-brand-border p-4"><DashboardLink to="/products/details" subtle>Go to Product Details & Pricing</DashboardLink></div>
        </DashboardPanel>

        <DashboardPanel title="Purchase & receiving pipeline" subtitle="Illustrative purchase orders from Zeinab's module" icon={ClipboardList}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[430px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-brand-muted"><tr><th className="px-5 py-3.5">Order / Supplier</th><th className="px-5 py-3.5">ETA</th><th className="px-5 py-3.5">Status</th></tr></thead>
              <tbody className="divide-y divide-brand-border">
                {DEMO_MANAGER_PURCHASE_ORDERS.map((order) => (
                  <tr key={order.id}>
                    <td className="px-5 py-4"><p className="font-mono text-xs font-bold text-brand-blue">{order.id}</p><p className="mt-1 font-semibold text-brand-navy">{order.supplier}</p><p className="mt-1 text-xs text-brand-muted">{order.lines} product lines</p></td>
                    <td className="px-5 py-4 text-xs text-brand-muted">{order.eta}</td>
                    <td className="px-5 py-4"><DashboardBadge tone={order.status === "Draft" ? "neutral" : "blue"}>{order.status}</DashboardBadge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="border-t border-brand-border p-4"><PendingModule>Purchase Orders & Receiving</PendingModule></div>
        </DashboardPanel>
      </div>

      <p className="flex items-start gap-2 rounded-xl bg-slate-100 px-4 py-3 text-xs leading-5 text-slate-600">
        <PackageSearch size={16} className="mt-0.5 shrink-0" />
        Price proposals are reviewed by the Owner. Product Managers may prepare and submit them, but cannot approve their own changes or bypass stock cost requirements.
      </p>
    </main>
  );
}
