import { ChevronRight, Package, X } from "lucide-react";
import { NavLink, useLocation } from "react-router";
import { NAV_GROUPS } from "../../routes/navigation";

const initialsOf = (name) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
const navRow = "flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm font-medium transition";
const submenuRow = "flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-sm leading-5 transition-colors";
const navHover = "text-slate-200 hover:bg-white/10 hover:text-white";

function SidebarLink({ item, onClose, nested = false }) {
  const Icon = item.icon;
  const row = nested ? submenuRow : navRow;
  const iconSize = nested ? 16 : 18;

  if (!item.enabled) {
    return (
      <span aria-disabled="true" title="This page has not been implemented yet" className={`${row} cursor-not-allowed text-slate-400/90`}>
        <Icon size={iconSize} className="shrink-0" />
        <span className="flex-1">{item.label}</span>
      </span>
    );
  }

  const activeStyle = nested
    ? "bg-brand-orange font-medium text-brand-navy"
    : "bg-brand-orange font-bold text-brand-navy shadow-lg shadow-orange-500/20";

  return (
    <NavLink
      to={item.path}
      end
      onClick={onClose}
      className={({ isActive }) => `${row} ${isActive ? activeStyle : navHover}`}
    >
      <Icon size={iconSize} className="shrink-0" />
      <span className="flex-1">{item.label}</span>
      {!nested && <ChevronRight size={14} className="shrink-0 opacity-50" />}
    </NavLink>
  );
}

export default function Sidebar({ open, onClose, role, userName }) {
  const { pathname } = useLocation();

  return (
    <>
      {open && <button className="fixed inset-0 z-40 bg-brand-navy/50 lg:hidden" aria-label="Close navigation" onClick={onClose} />}
      <aside className={`fixed inset-y-0 left-0 z-50 flex w-[260px] flex-col overflow-y-auto overscroll-contain bg-brand-navy text-white shadow-xl transition-[transform,translate,visibility] duration-200 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden lg:visible lg:static lg:w-auto lg:translate-x-0 lg:overflow-visible ${open ? "visible translate-x-0" : "invisible -translate-x-full"}`}>
        <div className="flex shrink-0 items-center gap-3 px-5 pb-9 pt-8">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-brand-orange text-brand-navy shadow-lg shadow-orange-500/20"><Package size={25} strokeWidth={2.2} /></div>
          <div className="min-w-0"><p className="truncate text-lg font-extrabold tracking-tight">Team15 Stock</p><p className="text-xs text-slate-300">Small shop inventory</p></div>
          <button onClick={onClose} className="ml-auto rounded-lg p-1 text-slate-300 hover:bg-white/10 lg:hidden" aria-label="Close sidebar"><X size={21} /></button>
        </div>

        <nav aria-label="Main navigation" className="shrink-0 space-y-9 px-4 pb-8">
          {NAV_GROUPS.map((group) => {
            const entries = group.items.map((item) => {
              if (!item.items) {
                return item.roles.includes(role) ? <SidebarLink key={item.path} item={item} onClose={onClose} /> : null;
              }

              const links = item.items.filter((link) => link.roles.includes(role));
              if (!links.length) return null;

              const Icon = item.icon;
              return (
                <details key={item.label} open={links.some((link) => link.path === pathname)} className="group">
                  <summary className={`${navRow} ${navHover} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}>
                    <Icon size={18} className="shrink-0" />
                    <span className="flex-1">{item.label}</span>
                    <ChevronRight size={14} className="shrink-0 opacity-50 transition-transform group-open:rotate-90" />
                  </summary>
                  <div className="ml-4 mt-1 space-y-1 border-l border-white/10 pl-2">
                    {links.map((link) => <SidebarLink key={link.path} item={link} onClose={onClose} nested />)}
                  </div>
                </details>
              );
            }).filter(Boolean);

            if (!entries.length) return null;
            return (
              <div key={group.title}>
                <p className="mb-4 px-3 text-[11px] font-extrabold uppercase tracking-[0.16em] text-slate-400">{group.title}</p>
                <div className="space-y-3">{entries}</div>
              </div>
            );
          })}
        </nav>

        <div className="mt-auto shrink-0 border-t border-white/10 px-5 py-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-orange text-sm font-bold text-brand-navy">{initialsOf(userName)}</div>
            <div className="min-w-0"><p className="truncate text-sm font-semibold">{userName}</p><p className="text-xs capitalize text-slate-400">{role.replaceAll("_", " ").toLowerCase()}</p></div>
          </div>
        </div>
      </aside>
    </>
  );
}
