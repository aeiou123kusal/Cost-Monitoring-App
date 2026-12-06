import { Fragment, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import TopBar from "../components/TopBar";
import { useApp } from "../context/AppContext";
import { api } from "../api";
import { fmtMoney, fmtNumber } from "../utils/format";
import { fmtDate } from "../utils/tenderUnits";
import { buildCostComparisonPdf } from "../utils/costComparisonPdf";

// Completed Tenders: the final cost of every tender marked completed - ALL cost categories,
// including the indirect expenses (salaries, utilities, head office petty cash, security,
// finance cost, welders, depreciation) taken from the Site Indirect and Head Office Common lists and recalculated live when the
// tender was marked completed. This is where the actual unit production cost is held.
const dash = "—";
const mny = (v) => (v == null ? dash : fmtMoney(v));
const sgn = (v, f) => (v == null ? dash : (v > 0 ? "+" : v < 0 ? "-" : "") + f(Math.abs(v)));
const vcol = (v) => (v == null || Math.abs(v) < 0.005 ? undefined : v > 0 ? "var(--red)" : "var(--green)");
const pctOf = (b, a) => (a == null || !(b > 0) ? null : ((a - b) / b) * 100);
const q = (v, d = 2) => (v == null ? dash : fmtNumber(v, d));
const R = { textAlign: "right" };

export default function CompletedTenders() {
  const { reference, showToast, confirmAction } = useApp();
  const [params, setParams] = useSearchParams();
  const [tenders, setTenders] = useState([]);
  const [conversions, setConversions] = useState({});
  const [loading, setLoading] = useState(true);
  const [siteId, setSiteId] = useState("all");
  const [open, setOpen] = useState({}); // key -> true

  const load = () => api.tenders().then((list) => setTenders(list.slice().reverse())).catch((e) => showToast(e.message, "error")).finally(() => setLoading(false));
  useEffect(() => {
    load();
    api.settings().then((d) => setConversions(d.materialUomConversions || {})).catch(() => {});
  }, []);

  const sites = reference?.sites || [];
  const list = useMemo(() => tenders.filter((t) => t.completedAt && (siteId === "all" || t.siteId === siteId)), [tenders, siteId]);
  const tenderId = params.get("tender") || "";
  const t = list.find((x) => String(x.id) === tenderId) || null;
  const c = t?.comparison;
  const toggle = (k) => setOpen((o) => ({ ...o, [k]: !o[k] }));
  const sectionKeys = useMemo(() => (c ? c.sections.map((s) => s.key) : []), [c]);
  const allOpen = sectionKeys.length > 0 && sectionKeys.every((k) => open[k]);

  function pdf() {
    try { buildCostComparisonPdf(t, reference, conversions, "completed"); }
    catch (e) { showToast(e.message, "error"); }
  }

  async function reopen() {
    const ok = await confirmAction({
      title: "Move back to Ongoing Tenders?",
      message: `Tender ${t.tenderNumber} will return to Ongoing Tenders so its results can be corrected. Its indirect costs will be calculated from the current Indirect Expenses again until you mark it completed once more.`,
      confirmLabel: "Move back", danger: false,
    });
    if (!ok) return;
    try { await api.reopenTender(t.id); setParams({}); await load(); showToast("Moved back to Ongoing Tenders"); }
    catch (e) { showToast(e.message, "error"); }
  }

  const uBud = c?.unitCost.directBudget, uAct = c?.unitCost.directActual, uAll = c?.unitCost.actual;

  return (
    <>
      <TopBar title="Completed Tenders" subtitle="Final cost of each completed tender — all cost categories including indirect expenses. Click a tender to see the details." />
      <div className="content">
        <div className="card">
          <div className="card-body">
            <div className="field-row">
              <div className="field">
                <label>Site</label>
                <select value={siteId} onChange={(e) => { setSiteId(e.target.value); setParams({}); }} style={{ minWidth: 220 }}>
                  <option value="all">All sites</option>
                  {sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
            </div>
          </div>
        </div>

        <div className="card">
          <div className="card-header"><div><div className="card-title">Completed tenders ({list.length})</div><div className="card-desc">Unit production cost per pole, budget vs actual.</div></div></div>
          <div className="card-body no-pad">
            {loading ? <div className="loading-block">Loading…</div> : list.length === 0 ? (
              <div className="empty-state"><p>No completed tenders yet. Mark a tender completed on Ongoing Tenders.</p></div>
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr><th style={{ textAlign: "left" }}>Tender No.</th><th>Site</th><th>Pole Type</th><th>Poles</th><th>Completed</th><th>Direct budget / pole</th><th>Direct actual / pole</th><th>Var %</th><th>Total actual / pole (incl. indirect)</th></tr>
                  </thead>
                  <tbody>
                    {list.map((x) => {
                      const cu = x.comparison.unitCost;
                      const v = cu.directActual == null ? null : cu.directActual - cu.directBudget;
                      const sel = String(x.id) === tenderId;
                      return (
                        <tr key={x.id} onClick={() => { setParams(sel ? {} : { tender: String(x.id) }); setOpen({}); }} style={{ cursor: "pointer", background: sel ? "var(--accent-soft, #E8EDDB)" : undefined }}>
                          <td className="row-label" style={{ textAlign: "left" }}>{sel ? "▾" : "▸"} {x.tenderNumber}</td>
                          <td>{x.siteName}</td>
                          <td>{x.productName}</td>
                          <td className="mono">{fmtNumber(x.comparison.poles)}</td>
                          <td>{fmtDate(x.completedAt.slice(0, 10))}</td>
                          <td className="mono">{mny(cu.directBudget)}</td>
                          <td className="mono">{mny(cu.directActual)}</td>
                          <td className="mono" style={{ color: vcol(v) }}>{sgn(pctOf(cu.directBudget, cu.directActual), (n) => n.toFixed(1) + "%")}</td>
                          <td className="mono" style={{ fontWeight: 700 }}>{mny(cu.actual)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {t && c && (
          <>
            <div className="kpi-grid">
              <Kpi label="Unit cost / pole (actual, all-inclusive)" value={mny(uAll)} note={`budget ${mny(c.unitCost.budget)}`} />
              <Kpi label="Direct manufacturing cost / pole — budget" value={mny(uBud)} />
              <Kpi label="Direct manufacturing cost / pole — actual" value={mny(uAct)} color={vcol(uAct == null ? null : uAct - uBud)} note={uAct == null ? "nothing recorded" : `${sgn(uAct - uBud, fmtMoney)} (${sgn(pctOf(uBud, uAct), (x) => x.toFixed(1))}%) vs budget`} />
              <Kpi label="Grand total cost — actual" value={mny(c.total.actual)} note={`${fmtNumber(c.poles)} ${c.basisIsProduced ? "poles produced" : "poles (tender qty)"}`} />
            </div>

            <div className="card">
              <div className="card-header">
                <div>
                  <div className="card-title">{t.tenderNumber} · {t.siteName} · {t.productName}</div>
                  <div className="card-desc">Casting {fmtDate(t.summary.firstDate)} to {fmtDate(t.summary.lastDate)} ({t.summary.castingDays} days) · completed {fmtDate(t.completedAt.slice(0, 10))}</div>
                </div>
                <div style={{ display: "flex", gap: 8 }}>
                  <button type="button" className="btn btn-sm" onClick={() => setOpen(allOpen ? {} : Object.fromEntries(sectionKeys.map((k) => [k, true])))}>{allOpen ? "Collapse all" : "Expand all"}</button>
                  <button type="button" className="btn btn-sm btn-primary" onClick={pdf}>⎘ Print PDF</button>
                  <button type="button" className="btn btn-sm" onClick={reopen}>Move back to Ongoing</button>
                </div>
              </div>
              <div className="card-body table-wrap">
                <table className="data-table" style={{ width: "100%" }}>
                  <thead>
                    <tr><th style={{ textAlign: "left" }}>Cost</th><th>Budget</th><th>Actual</th><th>Variance</th><th>Var %</th><th>Budget / pole</th><th>Actual / pole</th></tr>
                  </thead>
                  <tbody>
                    {c.layout.map((item) => {
                      if (item.kind === "section") {
                        const s = c.sections.find((x) => x.key === item.key);
                        return (
                          <Fragment key={s.key}>
                            <tr onClick={() => toggle(s.key)} style={{ cursor: "pointer", fontWeight: 700, background: open[s.key] ? "var(--surface-alt, #eef0f3)" : undefined }}>
                              <td style={{ textAlign: "left" }}>{open[s.key] ? "▾" : "▸"} {s.title.split(" (")[0]}</td>
                              <Nums budget={s.budget} actual={s.actual} poles={c.poles} noBudget={s.noBudget} />
                            </tr>
                            {open[s.key] && (
                              <tr><td colSpan={7} style={{ padding: 0, background: "var(--surface-alt, #f7f8fa)" }}>
                                <Detail section={s} poles={c.poles} open={open} toggle={toggle} />
                              </td></tr>
                            )}
                          </Fragment>
                        );
                      }
                      const grand = item.key === "grand";
                      return (
                        <tr key={item.key} style={{ fontWeight: 700, background: grand ? "var(--accent-soft, #dff0ec)" : "var(--surface-alt, #eef0f3)", borderTop: "2px solid var(--line, #cfd4dc)" }}>
                          <td style={{ textAlign: "left" }}>{item.label}</td>
                          <Nums budget={item.budget} actual={item.actual} poles={c.poles} />
                        </tr>
                      );
                    })}
                    <tr style={{ fontWeight: 700, background: "var(--surface-alt, #eef0f3)" }}>
                      <td style={{ textAlign: "left" }}>UNIT PRODUCTION COST PER POLE (all-inclusive)</td>
                      <td></td><td></td>
                      <td className="mono" style={{ ...R, color: vcol(uAll == null ? null : uAll - c.unitCost.budget) }}>{sgn(uAll == null ? null : uAll - c.unitCost.budget, fmtMoney)}</td>
                      <td className="mono" style={{ ...R, color: vcol(uAll == null ? null : uAll - c.unitCost.budget) }}>{sgn(pctOf(c.unitCost.budget, uAll), (x) => x.toFixed(1) + "%")}</td>
                      <td className="mono" style={R}>{mny(c.unitCost.budget)}</td>
                      <td className="mono" style={R}>{mny(uAll)}</td>
                    </tr>
                    <tr style={{ fontWeight: 700, background: "var(--surface-alt, #eef0f3)" }}>
                      <td style={{ textAlign: "left" }}>DIRECT MANUFACTURING COST PER POLE (budget vs actual)</td>
                      <td></td><td></td>
                      <td className="mono" style={{ ...R, color: vcol(uAct == null ? null : uAct - uBud) }}>{sgn(uAct == null ? null : uAct - uBud, fmtMoney)}</td>
                      <td className="mono" style={{ ...R, color: vcol(uAct == null ? null : uAct - uBud) }}>{sgn(pctOf(uBud, uAct), (x) => x.toFixed(1) + "%")}</td>
                      <td className="mono" style={R}>{mny(uBud)}</td>
                      <td className="mono" style={R}>{mny(uAct)}</td>
                    </tr>
                  </tbody>
                </table>
                <div style={{ fontSize: 12, color: "var(--ink-muted)", marginTop: 8 }}>
                  Variance = actual − budget (green = under budget, red = over). The budget is the standard cost frozen when the tender was assigned. Indirect costs are budgeted at the standard overhead per pole; the actual comes from the Site Indirect and Head Office Common lists and follows any later change to them or to the absorption rates. Machine cost is not reported by sites, so it is carried at standard on both sides.
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </>
  );
}

// Budget | Actual | Variance | Var % | Budget/pole | Actual/pole cells
function Nums({ budget, actual, poles, noBudget }) {
  const v = actual == null || noBudget ? null : actual - budget;
  return (
    <>
      <td className="mono" style={R}>{noBudget ? dash : mny(budget)}</td>
      <td className="mono" style={R}>{mny(actual)}</td>
      <td className="mono" style={{ ...R, color: vcol(v) }}>{sgn(v, fmtMoney)}</td>
      <td className="mono" style={{ ...R, color: vcol(v) }}>{sgn(pctOf(budget, actual), (x) => x.toFixed(1) + "%")}</td>
      <td className="mono" style={R}>{noBudget ? dash : mny(budget / poles)}</td>
      <td className="mono" style={R}>{actual == null ? dash : mny(actual / poles)}</td>
    </>
  );
}

const sm = { fontSize: 11.5 };
const subHead = { textAlign: "right" };

// month-by-month working of one allocated indirect cost
function MonthTable({ l }) {
  return (
    <>
      <table className="data-table" style={{ fontSize: 11 }}>
        <thead><tr><th style={{ textAlign: "left" }}>Month</th><th>Monthly amount</th><th>Effective days / month</th><th>Charged days (Mon-Sat)</th><th>Days shared with another tender</th><th>Charged to tender</th></tr></thead>
        <tbody>
          {l.months.map((m) => (
            <tr key={m.month}>
              <td className="row-label" style={{ textAlign: "left" }}>{m.month}</td>
              <td className="mono" style={R}>{mny(m.monthly)}{l.shareSites ? ` ÷ ${l.shareSites} sites = ${mny(m.monthly / l.shareSites)}` : ""}</td>
              <td className="mono" style={R}>{m.daysInMonth}</td>
              <td className="mono" style={R}>{m.castingDays}</td>
              <td className="mono" style={R}>{m.sharedDays}</td>
              <td className="mono" style={R}>{mny(m.value)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div style={{ fontSize: 11, color: "var(--ink-muted)", marginTop: 4 }}>
        Charge = monthly amount ÷ effective working days per month × charged days, Mon-Sat from the first to the last casting date (a day shared with another tender at the same site is split between them). Head Office amounts are already the site's absorption share.
      </div>
    </>
  );
}

function Detail({ section, poles, open, toggle }) {
  const isMat = section.key === "material";
  return (
    <div style={{ padding: "10px 16px 14px 30px" }}>
      {section.note && <div style={{ fontSize: 11.5, color: "var(--ink-muted)", marginBottom: 8 }}>{section.note}</div>}
      <table className="data-table" style={sm}>
        <thead>
          {isMat ? (
            <tr><th style={{ textAlign: "left" }}>Material</th><th>Unit</th><th>Budget qty</th><th>Actual qty</th><th>Qty variance</th><th>Budget rate</th><th>Actual rate</th><th>Budget value</th><th>Actual value</th><th>Variance</th></tr>
          ) : (
            <tr><th style={{ textAlign: "left" }}>Item</th><th style={{ textAlign: "left" }}>Budget working</th><th>Budget</th><th>Actual</th><th>Variance</th><th>Var %</th></tr>
          )}
        </thead>
        <tbody>
          {section.lines.map((l, li) => {
            const v = l.actual == null || l.budget == null ? null : l.actual - l.budget;
            const lk = `${section.key}:${li}:${l.label}`;
            const expandable = !!(l.parts && l.parts.length);
            const noBudget = l.budget == null;
            if (isMat) {
              const qv = l.qty && l.qty.actual != null ? l.qty.actual - l.qty.budget : null;
              return (
                <tr key={li}>
                  <td className="row-label" style={{ textAlign: "left" }}>{l.label}</td>
                  <td style={subHead}>{l.qty?.unit || ""}</td>
                  <td className="mono" style={R}>{l.qty ? q(l.qty.budget) : dash}</td>
                  <td className="mono" style={R}>{l.qty ? q(l.qty.actual) : dash}</td>
                  <td className="mono" style={{ ...R, color: vcol(qv) }}>{qv == null ? dash : sgn(qv, (x) => q(x))}</td>
                  <td className="mono" style={R}>{l.rate?.budget != null ? mny(l.rate.budget) : dash}</td>
                  <td className="mono" style={R}>{l.rate?.actual != null ? mny(l.rate.actual) : dash}</td>
                  <td className="mono" style={R}>{mny(l.budget)}</td>
                  <td className="mono" style={R}>{mny(l.actual)}</td>
                  <td className="mono" style={{ ...R, color: vcol(v) }}>{sgn(v, fmtMoney)}</td>
                </tr>
              );
            }
            const working = l.perPole != null ? `${fmtMoney(l.perPole)} per pole × ${fmtNumber(poles)} poles` : l.formula ? l.formula : noBudget ? "see section total" : "";
            return (
              <Fragment key={li}>
                <tr onClick={expandable ? () => toggle(lk) : undefined} style={expandable ? { cursor: "pointer" } : undefined}>
                  <td className="row-label" style={{ textAlign: "left" }}>{expandable ? (open[lk] ? "▾ " : "▸ ") : ""}{l.label}{l.note ? <span style={{ color: "var(--ink-muted)" }}> ({l.note})</span> : null}</td>
                  <td style={{ textAlign: "left", color: "var(--ink-muted)" }}>{working}</td>
                  <td className="mono" style={R}>{noBudget ? dash : mny(l.budget)}</td>
                  <td className="mono" style={R}>{mny(l.actual)}</td>
                  <td className="mono" style={{ ...R, color: vcol(v) }}>{noBudget ? dash : sgn(v, fmtMoney)}</td>
                  <td className="mono" style={{ ...R, color: vcol(v) }}>{noBudget ? dash : sgn(pctOf(l.budget, l.actual), (x) => x.toFixed(1) + "%")}</td>
                </tr>
                {expandable && open[lk] && (
                  <tr><td colSpan={6} style={{ padding: "4px 0 8px 24px" }}>
                    {l.parts.map((p) => {
                      const pk = `${lk}:${p.label}:${p.scope}`;
                      return (
                        <div key={pk} style={{ marginBottom: 4 }}>
                          <div onClick={() => toggle(pk)} style={{ cursor: "pointer", display: "flex", justifyContent: "space-between", maxWidth: 560, fontSize: 11.5, padding: "2px 0" }}>
                            <span>{open[pk] ? "▾ " : "▸ "}{p.label} <span style={{ color: "var(--ink-muted)" }}>({p.scope === "ho" ? "Head Office / common" : "site"})</span></span>
                            <span className="mono">{mny(p.amount)}</span>
                          </div>
                          {open[pk] && <div style={{ padding: "2px 0 6px 14px" }}><MonthTable l={p} /></div>}
                        </div>
                      );
                    })}
                  </td></tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
        <tfoot>
          {isMat ? (
            <tr><td colSpan={7} style={{ textAlign: "left" }}>Total {section.title.split(" (")[0]}</td><td className="mono" style={R}>{mny(section.budget)}</td><td className="mono" style={R}>{mny(section.actual)}</td><td className="mono" style={{ ...R, color: vcol(section.actual == null ? null : section.actual - section.budget) }}>{sgn(section.actual == null ? null : section.actual - section.budget, fmtMoney)}</td></tr>
          ) : (
            <tr>
              <td style={{ textAlign: "left" }}>Total {section.title.split(" (")[0]}</td>
              <td style={{ textAlign: "left", color: "var(--ink-muted)" }}>{section.budgetPerPole != null ? `${fmtMoney(section.budgetPerPole)} per pole × ${fmtNumber(poles)} poles` : ""}</td>
              <td className="mono" style={R}>{mny(section.budget)}</td>
              <td className="mono" style={R}>{mny(section.actual)}</td>
              <td className="mono" style={{ ...R, color: vcol(section.actual == null || section.budget == null ? null : section.actual - section.budget) }}>{section.budget == null ? dash : sgn(section.actual == null ? null : section.actual - section.budget, fmtMoney)}</td>
              <td></td>
            </tr>
          )}
        </tfoot>
      </table>
    </div>
  );
}

function Kpi({ label, value, note, color }) {
  return (
    <div className="kpi-tile">
      <div className="kpi-label">{label}</div>
      <div className="kpi-value" style={color ? { color } : undefined}>{value}</div>
      {note && <div className="kpi-note">{note}</div>}
    </div>
  );
}
