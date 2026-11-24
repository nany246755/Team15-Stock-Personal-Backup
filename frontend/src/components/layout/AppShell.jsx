import { useState } from "react";
import { Bell, ChevronRight, Menu } from "lucide-react";
import { Outlet, useLocation } from "react-router";
import Sidebar from "./Sidebar";
import { ALL_NAV_ITEMS } from "../../routes/navigation";

// Preview-only identity until the shared Cognito integration is implemented.
// Backend authorization will remain mandatory regardless of visible links.
export default function AppShell({ role = "OWNER", userName = "Nany Tamer" }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { pathname } = useLocation();
  const currentPage = ALL_NAV_ITEMS.find((item) => item.path === pathname);
  const initials = userName.split(/\s+/).filter(Boolean).slice(0, 2).map((word) => word[0]).join("").toUpperCase();

  return (
    <div className="min-h-screen bg-brand-canvas text-brand-ink lg:grid lg:grid-cols-[260px_minmax(0,1fr)]">
      <Sidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} role={role} userName={userName} />
      <div className="min-w-0">
        <header className="sticky top-0 z-30 flex min-h-[84px] flex-wrap items-center justify-between gap-3 border-b border-brand-border bg-white px-5 py-4 sm:px-8">
          <div className="flex items-center gap-3">
            <button onClick={() => setSidebarOpen(true)} aria-label="Open sidebar" className="rounded-xl border border-brand-border p-2.5 text-brand-navy lg:hidden"><Menu size={20} /></button>
            <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-sm font-semibold text-brand-ink">
              <span className="text-brand-muted">{currentPage?.section || "Workspace"}</span><ChevronRight size={16} className="text-brand-muted" /><span>{currentPage?.label || "Page"}</span>
            </nav>
          </div>
          <div className="flex items-center gap-2.5 sm:gap-4">
            <span className="rounded-md bg-blue-50 px-3 py-1.5 text-xs font-bold text-blue-700">{role.replaceAll("_", " ").toLowerCase()} view</span>
            <button disabled title="Notifications will be connected later" aria-label="Notifications not yet available" className="hidden rounded-xl border border-brand-border p-2.5 text-brand-blue opacity-60 sm:inline-flex"><Bell size={18} /></button>
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-orange text-sm font-extrabold text-brand-navy">{initials}</span>
          </div>
        </header>
        <div className="mx-auto w-full max-w-[1700px] px-4 py-7 sm:px-7 lg:px-9"><Outlet /></div>
      </div>
    </div>
  );
}
