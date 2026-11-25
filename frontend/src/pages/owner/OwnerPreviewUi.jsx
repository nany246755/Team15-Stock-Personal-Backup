import { FlaskConical, ShieldAlert } from "lucide-react";

export const ownerFieldClass = "w-full rounded-xl border border-brand-border bg-white px-3.5 py-2.5 text-sm text-brand-navy outline-none focus:border-brand-blue focus:ring-2 focus:ring-blue-100";

export function OwnerPreviewNotice({ children }) {
  return (
    <div role="status" className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
      <FlaskConical className="mt-0.5 shrink-0" size={20} aria-hidden="true" />
      <div><p className="font-extrabold">Frontend preview · no changes are saved</p><p className="mt-1 leading-5">{children}</p></div>
    </div>
  );
}

export function OwnerRoleWarning() {
  return (
    <main role="alert" className="flex items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-6 text-rose-900">
      <ShieldAlert size={21} className="shrink-0" />
      <div><p className="font-extrabold">Owner access required</p><p className="mt-1 text-sm">Only Owners may open this management page. The backend independently verifies the Cognito access token and current Neon role for each request.</p></div>
    </main>
  );
}

export function OwnerStatusBadge({ status }) {
  const values = {
    SUBMITTED: ["Awaiting review", "bg-amber-100 text-amber-800"],
    APPROVED: ["Approved", "bg-emerald-100 text-emerald-800"],
    REJECTED: ["Rejected", "bg-rose-100 text-rose-800"],
    APPLIED: ["Prices applied", "bg-blue-100 text-blue-800"],
    ACTIVE: ["Active", "bg-emerald-100 text-emerald-800"],
    INACTIVE: ["Inactive", "bg-slate-100 text-slate-700"],
    INVITED: ["Preview invite", "bg-blue-100 text-blue-800"]
  };
  const [label, color] = values[status] ?? [String(status), "bg-slate-100 text-slate-700"];
  return <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-extrabold ${color}`}>{label}</span>;
}

export function OwnerStatCard({ icon: Icon, label, value, note, color = "blue" }) {
  const palette = {
    blue: "text-brand-blue bg-blue-50 border-l-brand-blue",
    teal: "text-teal-700 bg-teal-50 border-l-brand-teal",
    amber: "text-amber-700 bg-amber-50 border-l-brand-orange",
    purple: "text-purple-700 bg-purple-50 border-l-brand-purple"
  };
  const [textColor, background, borderColor] = (palette[color] ?? palette.blue).split(" ");
  return (
    <article className={`rounded-2xl border border-brand-border border-l-4 bg-white p-5 shadow-sm ${borderColor}`}>
      <div className="flex items-start justify-between gap-2">
        <div><p className="text-xs font-bold uppercase tracking-wide text-brand-muted">{label}</p><p className="mt-3 text-3xl font-black tabular-nums text-brand-navy">{value}</p></div>
        <span className={`rounded-xl p-3 ${background} ${textColor}`}><Icon size={20} aria-hidden="true" /></span>
      </div>
      <p className="mt-3 text-xs leading-5 text-brand-muted">{note}</p>
    </article>
  );
}
