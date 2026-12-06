import { useState } from "react";
import { useApp } from "../context/AppContext";
import { MONTH_NAMES } from "../utils/format";

export default function TopBar({ title, subtitle, showMonth = false }) {
  const { months, selectedMonthId, setSelectedMonthId, createMonth, showToast } = useApp();
  const [showNew, setShowNew] = useState(false);

  return (
    <header className="topbar">
      <div>
        <div className="topbar-title">{title}</div>
        {subtitle && <div className="topbar-sub">{subtitle}</div>}
      </div>
      {showMonth && (<div className="month-picker">
        <select
          className="month-select"
          value={selectedMonthId || ""}
          onChange={(e) => setSelectedMonthId(Number(e.target.value))}
        >
          {months.length === 0 && <option value="">No months yet</option>}
          {months.map((m) => (
            <option key={m.id} value={m.id}>{m.label}</option>
          ))}
        </select>
        <button className="btn btn-primary btn-sm" onClick={() => setShowNew(true)}>+ New Month</button>
      </div>)}

      {showNew && (
        <NewMonthDialog
          onClose={() => setShowNew(false)}
          onCreate={async (year, month) => {
            try {
              await createMonth(year, month);
              setShowNew(false);
            } catch (e) {
              showToast(e.message, "error");
            }
          }}
        />
      )}
    </header>
  );
}

function NewMonthDialog({ onClose, onCreate }) {
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);

  return (
    <div className="pop-overlay" style={overlayStyle} onClick={onClose}>
      <div className="pop-dialog" style={dialogStyle} onClick={(e) => e.stopPropagation()}>
        <h3 style={{ marginBottom: 4 }}>Start a new month</h3>
        <p style={{ fontSize: 13, color: "var(--ink-muted)", marginBottom: 16 }}>
          Material prices and incentive rates carry forward from the latest existing month as defaults, ready for your review.
        </p>
        <div className="field-row">
          <div className="field">
            <label>Month</label>
            <select value={month} onChange={(e) => setMonth(Number(e.target.value))}>
              {MONTH_NAMES.map((m, i) => (
                <option key={m} value={i + 1}>{m}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label>Year</label>
            <input type="number" value={year} onChange={(e) => setYear(Number(e.target.value))} style={{ minWidth: 100 }} />
          </div>
        </div>
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 20 }}>
          <button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" onClick={() => onCreate(year, month)}>Create Month</button>
        </div>
      </div>
    </div>
  );
}

const overlayStyle = {
  position: "fixed", inset: 0, background: "rgba(16,24,40,0.45)",
  display: "flex", alignItems: "center", justifyContent: "center", zIndex: 200,
};

const dialogStyle = {
  background: "#fff", borderRadius: 12, padding: 24, width: 380,
  boxShadow: "0 20px 40px rgba(16,24,40,0.25)",
};
