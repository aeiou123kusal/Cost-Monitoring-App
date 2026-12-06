import { useState } from "react";
import { api } from "../api";
import { Modal, PoleElevation, prodLabel } from "../components/BedDrawing";
import { FileList } from "../components/TestFiles";
import { LoadForm, LoadList, Vehicles } from "../components/Dispatch";
import PoleLayers from "../components/PoleLayers";
import { tenderReadiness } from "../context/ProgressContext";

const TONE = { forTest: ["#6d28d9", "#ede9fe"], forDelivery: ["#0f7a3d", "#e3f7ea"], failed: ["#c0392b", "#fdecea"] };

// Pole Stack: finished stock - poles released from the beds and not yet delivered.
export default function PoleStack(props) {
  const { data, setData, showToast, confirmAction, user } = props;
  const [siteId, setSiteId] = useState("");
  const [sel, setSel] = useState(null); // { releaseId, serial }
  const [perLayer, setPerLayer] = useState(4);
  const known = new Set(data.tenders.map((t) => t.id));
  const items = data.stack.filter((p) => (!siteId || p.siteId === siteId) && (!p.tenderId || known.has(p.tenderId)));
  const siteName = (id) => data.sites.find((s) => s.id === id)?.name;
  const mayDeliver = user.role !== "level2";
  async function removeOld(p) {
    if (!(await confirmAction({ title: "Remove from stack?", message: "This pole is not linked to a tender. Remove it once it has left the site.", confirmLabel: "Remove" }))) return;
    try { setData(await api.removeFromStack({ releaseId: p.releaseId, serial: p.serial })); setSel(null); showToast("Removed"); } catch (e) { showToast(e.message, "error"); }
  }
  const pole = sel && data.stack.find((p) => p.releaseId === sel.releaseId && p.serial === sel.serial);
  const pt = pole && data.tenders.find((t) => t.id === pole.tenderId);
  const pr = pt && pt.poles.find((p) => p.serial === pole.serial);
  const groups = data.sites.filter((s) => !siteId || s.id === siteId).map((s) => ({ site: s, keys: [...new Set(items.filter((p) => p.siteId === s.id).map((p) => p.tenderId || `old:${p.tenderNumber}`))] })).filter((g) => g.keys.length);
  const row = (k, v) => <tr key={k}><td style={{ textAlign: "left", color: "var(--ink-muted)", width: 150 }}>{k}</td><td style={{ textAlign: "left" }}>{v}</td></tr>;
  return (
    <>
      {data.sites.length > 1 && <label style={{ fontSize: 12 }}>Site<br /><select className="cell-input" value={siteId} onChange={(e) => setSiteId(e.target.value)}><option value="">All sites</option>{data.sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>}
      <div style={{ margin: "8px 0", fontSize: 13 }}><strong>{items.filter((p) => !p.isTest).length}</strong> finished pole(s) in stock{items.some((p) => p.isTest) ? ` + ${items.filter((p) => p.isTest).length} tested pole(s) kept back` : ""} · click a pole for its details</div>
      <label style={{ fontSize: 12 }}>Poles in each layer <select className="cell-input" value={perLayer} onChange={(e) => setPerLayer(Number(e.target.value))}>{[3, 4, 5, 6].map((n) => <option key={n} value={n}>{n}</option>)}</select></label>
      <Vehicles {...props} />
      {!items.length && <div className="card-desc">The stack is empty. Poles appear here when a bed line is marked released.</div>}
      {groups.map(({ site, keys }) => (
        <div key={site.id} style={{ marginBottom: 14 }}>
          <div style={{ fontWeight: 700, borderBottom: "2px solid #3d454d", marginBottom: 8, paddingBottom: 2 }}>{site.name}</div>
          {keys.map((key) => {
            const list = items.filter((p) => p.siteId === site.id && (p.tenderId || `old:${p.tenderNumber}`) === key).sort((a, b) => a.serial - b.serial).map((p) => ({ ...p, failed: data.tenders.find((x) => x.id === p.tenderId)?.poles.find((y) => y.serial === p.serial)?.strength === "failed" }));
            const t = data.tenders.find((x) => x.id === key);
            const r = t ? tenderReadiness(t, data) : null;
            const [ink, bg] = TONE[r?.code] || ["#3d454d", "#f1f3f6"];
            return (
              <div key={key} style={{ border: "1px solid #c3c9d3", borderRadius: 8, padding: 10, marginBottom: 10 }}>
                <strong>{list[0].tenderNumber}</strong>{t ? ` · ${t.productName} · ${list.filter((p) => !p.isTest).length} of ${t.deliverable} deliverable pole(s) in stack` : ` · ${list.length} pole(s) from an unrecorded tender`}
                {r && <div style={{ background: bg, color: ink, fontWeight: 700, borderRadius: 6, padding: "5px 10px", marginTop: 6, fontSize: 13 }}>{r.code === "delivered" ? `${r.text} - tested pole kept back` : r.text}{r.code === "forTest" && <span style={{ fontWeight: 400 }}> (Engineer records it in Test Results &gt; External tests)</span>}</div>}
                <PoleLayers list={list} perLayer={perLayer} onPick={(p) => setSel({ releaseId: p.releaseId, serial: p.serial })} />
                {r?.code === "forDelivery" && mayDeliver && <LoadForm key={(t.progress.loads || []).length} {...props} t={t} />}
                {t && <LoadList {...props} t={t} />}
              </div>
            );
          })}
        </div>
      ))}
      <div style={{ fontSize: 11, color: "var(--ink-muted)" }}>Each tender is stacked layer by layer: layer 1 (bottom) holds the poles released first. Gold outline = released on judgement. Red = failed strength test. T = external test pole, not delivered.</div>
      {pole && (
        <Modal title={pole.serial < 0 ? "Pole of an unrecorded tender" : `Pole ${pole.serial}`} onClose={() => setSel(null)} width={680}>
          {pt && <PoleElevation pid={pt.productId} />}
          <table className="data-table" style={{ fontSize: 13, marginTop: 8 }}><tbody>
            {row("Site", siteName(pole.siteId))}
            {row("Tender", pole.tenderNumber)}
            {pt && row("Pole type", prodLabel(data.yard, pt.productId))}
            {row("Casting date", pole.castDate)}
            {pr && row("Age to date", `${pr.age} days (${pr.age >= data.maturityDays ? "matured" : "maturing"})`)}
            {row("Released", `${pole.releasedOn} from ${pole.from}, marked by ${pole.releasedBy}`)}
            {row("Release authority", `${pole.approvedBy}${pole.override ? " (on judgement)" : ""}`)}
            {pr && row("Cube results", pr.tests.length ? pr.tests.map((x) => <div key={x.id}>{x.mpa} N/mm2 at {x.ageAtTest} days ({x.date})</div>) : "not recorded")}
            {pr && row("Test status", pr.status.label)}
            {pr && row("Internal tests", pr.internalTests.length ? pr.internalTests.map((x) => `${x.date} ${x.result} - ${x.note}`).join("; ") : "none on this pole")}
            {pt && row("External test", pole.isTest ? `This was the tested pole: ${pt.progress.externalTest?.result} on ${pt.progress.externalTest?.date}` : pt.progress.externalTest ? `Tender ${pt.progress.externalTest.result === "pass" ? "passed" : "FAILED"} on ${pt.progress.externalTest.date}` : "pending")}
            {pt && row("Cube reports", <FileList {...props} tender={pt} kind="cube" serial={pole.serial} />)}
          </tbody></table>
          {!pole.tenderId && user.role === "admin" && <button className="btn" style={{ marginTop: 8 }} onClick={() => removeOld(pole)}>Remove from stack</button>}
        </Modal>
      )}
    </>
  );
}
