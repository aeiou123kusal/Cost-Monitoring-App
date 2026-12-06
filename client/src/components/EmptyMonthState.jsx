import { useState } from "react";
import { useApp } from "../context/AppContext";
import { MONTH_NAMES } from "../utils/format";

export default function EmptyMonthState() {
  const { createMonth, showToast } = useApp();
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);

  return (
    <div className="card">
      <div className="card-body">
        <div className="empty-state">
          <h3>No month selected yet</h3>
          <p>Create your first month to start entering production, cost and expense records.</p>
          <div className="field-row" style={{ justifyContent: "center" }}>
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
            <button
              className="btn btn-primary"
              onClick={async () => {
                try {
                  await createMonth(year, month);
                } catch (e) {
                  showToast(e.message, "error");
                }
              }}
            >
              Create Month
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
