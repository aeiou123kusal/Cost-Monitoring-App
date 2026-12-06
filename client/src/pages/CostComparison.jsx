import { Fragment, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import TopBar from "../components/TopBar";
import { useApp } from "../context/AppContext";
import { api } from "../api";
import { fmtMoney, fmtNumber } from "../utils/format";
import { fmtDate } from "../utils/tenderUnits";
import { buildCostComparisonPdf } from "../utils/costComparisonPdf";

// Cost comparison: budget vs actual unit production cost for one tender.
// At a glance only the category totals show; click a category to see its lines (with
// quantities and rates for materials), click an overhead line to see its monthly working.
const dash = "—";
const mny = (v) => (v == null ? dash : fmtMoney(v));
const sgn = (v, f) => (v == null ? dash : (v > 0 ? "+" : v < 0 ? "-" : "") + f(Math.abs(v)));
const vcol = (v) => (v == null || Math.abs(v) < 0.005 ? undefined : v > 0 ? "var(--red)" : "var(--green)");
const pctOf = (b, a) => (a == null || !(b > 0) ? null : ((a - b) / b) * 100);
const q = (v, d = 2) => (v == null ? dash : fmtNumber(v, d));
const R = { textAlign: "right" };

export default function CostComparison() {
  const { reference, showToast } = useApp();
  const [params, setParams] = useSearchParams();
  const [tenders, setTenders] = useState([]);
  const [conversions, setConversions] = useState({});
  const [open, setOpen] = useState({}); // key -> true

  useEffect(() => {
    api.tenders().then((list) => setTenders(list.slice().reverse())).catch((e) => showToast(e.message, "error"));
    api.settings().then((d) => setConversions(d.materialUomConversions || {})).catch(() => {});
  }, []);

  const tenderId = params.get("tender") || (tenders[0] ? String(tenders[0].id) : "");
  const t = tenders.find((x) => String(x.id) === tenderId) || null;
  const c = t?.comparison;
  const toggle = (k) => setOpen((o) => ({ ...o, [k]: !o[k] }));
  const sectionKeys = useMemo(() => (c ? c.sections.map((s) => s.key) : []), [c]);
  const allOpen = sectionKeys.length > 0 && sectionKeys.every((k) => open[k]);

  function pdf() {
    try { buildCostComparisonPdf(t, reference, conversions); }
    catch (e) { showToast(e.message, "error"); }
  }

  const uBud = c?.unitCost.budget, uAct = c?.unitCost.actual;

  return (
    <>
      <TopBar title="Cost Comparison" subtitle="Budget vs actual unit production cost of a tender — click a heading to see the details and workings" />
      <div className="content">
        <div className="card">
          <div className="card-body">
            <div className="entry-bar">
              <div className="entry-field">
                <span className="entry-step">Tender</span>
                <select value={tenderId} onChange={(e) => { setParams({ tender: e.target.value }); setOpen({}); }} style={{ minWidth: 360 }}>
                  {tenders.map((x) => <option key={x.id} value={x.id}>{x.tenderNumber} — {x.siteName} — {x.productName} ({x.summary.status})</option>)}
                </select>
              </div>
              <button type="button" className="btn btn-primary" disabled={!t} onClick={pdf}>Download PDF</button>
            </div>
          </div>
        </div>

        {!t ? <div className="card"><div className="card-body">No tenders yet.</div></div> : (
          <>
            <div className="kpi-grid">
              <Kpi label="Unit cost / pole — budget" value={mny(uBud)} />
              <Kpi label="Unit cost / pole — actual" value={mny(uAct)} color={vcol(uAct == null ? null : uAct - uBud)} note={uAct == null ? "nothing recorded yet" : `${sgn(uAct - uBud, fmtMoney)} (${sgn(pctOf(uBud, uAct), (x) => x.toFixed(1))}%) vs budget`} />
              <Kpi label="Total cost — budget" value={mny(c.total.budget)} note={`${fmtNumber(c.poles)} ${c.basisIsProduced ? "poles produced" : "poles (tender qty)"}`} />
              <Kpi label="Total cost — actual" value={mny(c.total.actual)} />
            </div>

            <div className="card">
              <div className="card-header">
                <div>
                  <div className="card-title">{t.tenderNumber} · {t.siteName} · {t.productName}</div>
                  <div className="card-desc">
                    Casting {fmtDate(t.summary.firstDate)} to {fmtDate(t.summary.lastDate)} ({t.summary.castingDays} days) · {t.summary.status}
                    {!c.hasActuals && " · no actual data recorded yet (budget only)"}
                  </div>
                </div>
                <button type="button" className="btn btn-sm" onClick={() => setOpen(allOpen ? {} : Object.fromEntries(sectionKeys.map((k) => [k, true])))}>
                  {allOpen ? "Collapse all" : "Expand all"}
                </button>
              </div>
              <div className="card-body table-wrap">
                <table className="data-table" style={{ width: "100%" }}>
                  <thead>
                    <tr><th style={{ textAlign: "left" }}>Cost</th><th>Budget</th><th>Actual</th><th>Variance</th><th>Var %</th><th>Budget / pole</th><th>Actual / pole</th></tr>
                  </thead>
                  <tbody>
                    {c.sections.map((s) => (
                      <Fragment key={s.key}>
                        <tr onClick={() => toggle(s.key)} style={{ cursor: "pointer", fontWeight: 700, background: open[s.key] ? "var(--surface-alt, #eef0f3)" : undefined }}>
                          <td style={{ textAlign: "left" }}>{open[s.key] ? "▾" : "▸"} {s.title.split(" (")[0]}</td>
                          <Nums budget={s.budget} actual={s.actual} poles={c.poles} />
                        </tr>
                        {open[s.key] && (
                          <tr><td colSpan={7} style={{ padding: 0, background: "var(--surface-alt, #f7f8fa)" }}>
                            <Detail section={s} poles={c.poles} open={open} toggle={toggle} />
                          </td></tr>
                        )}
                      </Fragment>
                    ))}
                    <tr style={{ fontWeight: 700, borderTop: "2px solid var(--line, #cfd4dc)" }}>
                      <td style={{ textAlign: "left" }}>Total cost before provision</td>
                      <Nums budget={c.subtotal.budget} actual={c.subtotal.actual} poles={c.poles} />
                    </tr>
                    <tr>
                      <td style={{ textAlign: "left" }}>Provision for missing costs &amp; depreciation ({c.provision.pct}% of total cost)</td>
                      <Nums budget={c.provision.budget} actual={c.provision.actual} poles={c.poles} />
                    </tr>
                    <tr style={{ fontWeight: 700, background: "var(--surface-alt, #eef0f3)" }}>
                      <td style={{ textAlign: "left" }}>TOTAL COST OF TENDER</td>
                      <Nums budget={c.total.budget} actual={c.total.actual} poles={c.poles} />
                    </tr>
                    <tr style={{ fontWeight: 700, background: "var(--surface-alt, #eef0f3)" }}>
                      <td style={{ textAlign: "left" }}>UNIT PRODUCTION COST PER POLE</td>
                      <td></td><td></td>
                      <td className="mono" style={{ ...R, color: vcol(uAct == null ? null : uAct - uBud) }}>{sgn(uAct == null ? null : uAct - uBud, fmtMoney)}</td>
                      <td className="mono" style={{ ...R, color: vcol(uAct == null ? null : uAct - uBud) }}>{sgn(pctOf(uBud, uAct), (x) => x.toFixed(1) + "%")}</td>
                      <td className="mono" style={R}>{mny(uBud)}</td>
                      <td className="mono" style={R}>{mny(uAct)}</td>
                    </tr>
                  </tbody>
                </table>
                <div style={{ fontSize: 12, color: "var(--ink-muted)", marginTop: 8 }}>
                  Variance = actual − budget (green = under budget, red = over). The budget is the standard cost frozen when the tender was assigned, for the poles costed. Machine cost is not reported by sites, so it is carried at standard on both sides.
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

function Detail({ section, poles, open, toggle }) {
  const isMat = section.key === "material";
  const hasWorkings = section.lines.some((l) => l.months);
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
          {section.lines.map((l) => {
            const v = l.actual == null || l.budget == null ? null : l.actual - l.budget;
            const lk = `${section.key}:${l.label}`;
            const expandable = !!l.months;
            const noBudget = l.budget == null;
            if (isMat) {
              const qv = l.qty && l.qty.actual != null ? l.qty.actual - l.qty.budget : null;
              return (
                <tr key={l.label}>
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
              <Fragment key={l.label}>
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
                  </td></tr>
                )}
              </Fragment>
            );
          })}
          {section.lines.length === 0 && <tr><td colSpan={isMat ? 10 : 6} style={{ textAlign: "center", color: "var(--ink-faint)", padding: 14 }}>{hasWorkings ? "" : "Nothing recorded yet."}</td></tr>}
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
              <td className="mono" style={{ ...R, color: vcol(section.actual == null ? null : section.actual - section.budget) }}>{sgn(section.actual == null ? null : section.actual - section.budget, fmtMoney)}</td>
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
