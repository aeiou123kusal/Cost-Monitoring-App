import { useState } from "react";
import { tenderReadiness } from "../context/ProgressContext";
import { LoadForm, LoadList, Vehicles } from "../components/Dispatch";
import DeliveredTenders from "./DeliveredTenders";

// Completed Tenders (2026-12-06): a tender appears here once its LAST pole has been released from the beds.
// Delivery is arranged from here: choose the vehicle, enter the serial numbers (any order), then print the delivery report
// (vehicle, dispatch no., age of every pole, final inspection declaration, signatures) for the tender file.
const allReleased = (t) => t.castingDone && !Object.values(t.places || {}).some((p) => p.loc === "bed" || p.loc === "unplaced");

export default function CompletedDelivery(props) {
  const { data, user } = props;
  const [open, setOpen] = useState(null);
  const ready = data.tenders.filter((t) => !t.progress.delivery && !t.progress.archivedAt && allReleased(t));
  return (
    <>
      <Vehicles {...props} />
      <h3 style={{ margin: "6px 0 8px", fontSize: 14 }}>Completed casting · all poles released · delivery in progress</h3>
      <div className="table-wrap" style={{ marginBottom: 12 }}><table className="data-table">
        <thead><tr><th style={{ textAlign: "left" }}>Tender</th><th>Site</th><th>Pole</th><th>Poles to deliver</th><th>Loaded</th><th>Still to load</th><th style={{ textAlign: "left" }}>Status</th><th></th></tr></thead>
        <tbody>
          {ready.map((t) => {
            const loads = t.progress.loads || [], loaded = loads.reduce((a, l) => a + l.serials.length, 0), need = t.castSerials.length - (t.progress.testPoleSerial ? 1 : 0);
            const st = tenderReadiness(t, data);
            return [
              <tr key={t.id}><td style={{ textAlign: "left", fontWeight: 700 }}>{t.tenderNumber}</td><td>{t.siteName}</td><td>{t.productName}</td><td>{need}</td><td>{loaded}</td><td>{Math.max(0, need - loaded)}</td>
                <td style={{ textAlign: "left" }}>{st.text}</td>
                <td><button className="btn btn-primary" onClick={() => setOpen(open === t.id ? null : t.id)}>{open === t.id ? "Close" : "Arrange delivery"}</button></td></tr>,
              open === t.id && <tr key={t.id + "d"}><td colSpan={8} style={{ textAlign: "left" }}><Delivery {...props} t={t} status={st} /></td></tr>,
            ];
          })}
          {!ready.length && <tr><td colSpan={8} style={{ textAlign: "left" }}>No tender has all its poles released yet. A tender appears here when its last pole is released from the bed.</td></tr>}
        </tbody>
      </table></div>
      <h3 style={{ margin: "14px 0 8px", fontSize: 14 }}>Delivered tenders</h3>
      <DeliveredTenders {...props} />
    </>
  );
}

function Delivery(props) {
  const { t, status, user } = props;
  const x = t.progress.externalTest;
  const blocked = !x || x.result !== "pass" ? "Delivery starts after the external test has passed (marked by the Engineer in Test Results)." : user.role === "level2" ? "Deliveries are recorded by the site user or the Admin." : null;
  const left = t.castSerials.filter((s) => s !== t.progress.testPoleSerial && !(t.progress.loads || []).some((l) => l.serials.includes(s)));
  return (
    <div>
      <LoadList {...props} />
      {blocked ? <div style={{ border: "1px solid #F2CBA4", background: "#FFF6EA", borderRadius: 8, padding: 10, marginTop: 8, fontSize: 13 }}>{blocked}</div>
        : left.length ? <LoadForm {...props} /> : <div style={{ marginTop: 8, fontSize: 13 }}>Every pole has been loaded.</div>}
    </div>
  );
}
