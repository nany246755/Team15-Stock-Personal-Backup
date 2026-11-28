import { useState } from "react";
import { nextActions } from "./transferApi.js";

const LABELS = {
  approve: ["Approve", "Approving…"],
  reject: ["Reject", "Rejecting…"],
  dispatch: ["Dispatch from warehouse", "Dispatching…"],
  receive: ["Receive everything at the shop", "Receiving…"],
  complete: ["Complete transfer", "Completing…"],
};

const HINTS = {
  DRAFT: "Approve to allow this transfer, or reject it.",
  APPROVED: "Dispatching takes the units out of the source location now.",
  DISPATCHED: "Receiving puts the units into the destination shop's stock.",
  PARTIAL: "Receive the rest to finish.",
  RECEIVED: "Everything arrived. Complete to close the transfer.",
};

// The Owner moves a transfer to its next step. The backend checks the role and the stock again.
export default function TransferActions({ transfer, api, onDone }) {
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const actions = nextActions(transfer.status);
  if (actions.length === 0) return null;

  async function run(action) {
    if (busy) return;
    setBusy(action);
    setError("");
    try {
      await api[action](transfer);
      onDone();
    } catch (problem) {
      setError(problem.message);
    } finally {
      setBusy("");
    }
  }

  return (
    <div style={{ marginTop: 16, display: "grid", gap: 10 }}>
      <p style={{ margin: 0, color: "#64748B", fontSize: 13 }}>{HINTS[transfer.status]}</p>
      {error && <p role="alert" style={{ margin: 0, color: "#B91C1C", fontWeight: 600 }}>{error}</p>}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
        {actions.map((action) => (
          <button key={action} type="button" onClick={() => run(action)} disabled={Boolean(busy)}
            className={action === "reject" ? "" : "shop-refresh-button"}
            style={action === "reject" ? { border: "1px solid #FCA5A5", background: "#FFFFFF", color: "#B91C1C", borderRadius: 10, padding: "10px 16px", fontWeight: 700, cursor: "pointer" } : undefined}>
            {busy === action ? LABELS[action][1] : LABELS[action][0]}
          </button>
        ))}
      </div>
    </div>
  );
}
