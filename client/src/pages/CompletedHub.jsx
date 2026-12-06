import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import CompletedTenders from "./CompletedTenders";
import { DeliveredPage } from "./SitePages";

// One "Completed Tenders" tab for the Admin: delivery & dispatch, and the final cost (costing screen unchanged).
export default function CompletedHub() {
  const [params] = useSearchParams();
  const [tab, setTab] = useState(params.get("tender") ? "cost" : "delivery");
  return (
    <>
      <div className="tabs" style={{ padding: "8px 16px 0" }}>{[["delivery", "🚚 Delivery & dispatch"], ["cost", "₨ Final cost"]].map(([k, l]) => <button key={k} className={"tab-btn" + (tab === k ? " active" : "")} onClick={() => setTab(k)}>{l}</button>)}</div>
      {tab === "delivery" ? <DeliveredPage /> : <CompletedTenders />}
    </>
  );
}
