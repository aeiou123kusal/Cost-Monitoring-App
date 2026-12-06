import { Fragment, useEffect, useState } from "react";
import TopBar from "../components/TopBar";
import EmptyMonthState from "../components/EmptyMonthState";
import { useApp } from "../context/AppContext";
import { api } from "../api";
import { fmtMoney, fmtNumber } from "../utils/format";
import { OVERHEAD_LINES } from "../utils/tenderUnits";
import { newReport } from "../utils/pdf";

// Same structure as the completed-tender cost report.
const directMfg = (p) => p.material.total + p.labor.total + p.machine.total + p.testPoleCharges;
const petty = (p) => p.pettyCash || 0;
const siteInd = (p) => p.overheadSplit?.siteTotal || 0;
const commonInd = (p) => p.overheadSplit?.commonTotal || 0;
const finInd = (p) => p.overheadSplit?.financeTotal || 0;

export default function StdCostCatalog() {
  const { activeMonthId: selectedMonthId, activeMonth, reference, showToast } = useApp();
  const [catalog, setCatalog] = useState(null);
  const [materialPrices, setMaterialPrices] = useState([]);
  const [loading, setLoading] = useState(false);
  const [siteTab, setSiteTab] = useState(null);
  const [expanded, setExpanded] = useState(null); // productId currently showing workings

  useEffect(() => {
    if (!selectedMonthId) return;
    setLoading(true);
    setExpanded(null);
    Promise.all([api.stdCostCatalog(selectedMonthId), api.materialPrices(selectedMonthId)])
      .then(([data, prices]) => {
        setCatalog(data);
        setMaterialPrices(prices);
        setSiteTab((prev) => prev || data[0]?.siteId);
      })
      .catch((e) => showToast(e.message, "error"))
      .finally(() => setLoading(false));
  }, [selectedMonthId]);

  const activeSite = catalog?.find((s) => s.siteId === siteTab);
  const materials = reference?.materials || [];
  const products = reference?.products || [];

  // A suppliedFrom site (e.g. Embilipitiya) has no price row of its own only for the
  // actual concrete-mix ingredients (materials.concreteMix) - mirrors costEngine.js's
  // getMaterialPrice redirect so the workings breakdown shows the price it's actually
  // costed at. Reinforcement steel and Mould Oil are unaffected and use this site's own
  // row as normal (2026-09-11 correction).
  function priceFor(materialId) {
    const site = (reference?.sites || []).find((s) => s.id === siteTab);
    const material = materials.find((m) => m.id === materialId);
    const effectiveSiteId = (site?.suppliedFrom && material?.concreteMix) ? site.suppliedFrom : siteTab;
    const row = materialPrices.find((r) => r.siteId === effectiveSiteId && r.materialId === materialId);
    return row ? row.price : 0;
  }

  // Print the standard cost of every product for the site on screen (or all sites).
  function printCatalog(allSites) {
    const m = (v) => fmtMoney(v || 0).replace(/[−–]/g, "-");
    const r = newReport("Standard Cost Catalog", activeMonth?.label, allSites ? "Standard Cost per Pole - All Sites" : `Standard Cost per Pole - ${activeSite?.siteName}`);
    for (const site of allSites ? catalog : [activeSite]) {
      if (!site) continue;
      r.addSectionTitle(site.siteName);
      r.addTable({
        head: [["Product", "Material", "Labor", "Machine", "Test Pole", "Direct Mfg Cost", "Site Petty Cash", "Site Indirect", "Common Share", "Total Indirect", "Cost excl. Finance", "Finance", "Std Total / Pole"]],
        body: site.products.map((p) => [p.productName, m(p.material.total), m(p.labor.total), m(p.machine.total), m(p.testPoleCharges), m(directMfg(p)), m(petty(p)), m(siteInd(p)), m(commonInd(p)), m(siteInd(p) + commonInd(p)), m(p.total - finInd(p)), m(finInd(p)), m(p.total)]),
        leftAlignCols: [0],
        dense: true,
      });
    }
    r.addNote("Standard cost per pole at the latest material prices and the standard rates. Site petty cash is Rs. 200,000 per tender over the standard tender size; indirect cost = site indirect + common share (Head Office); finance cost is shown separately. All are worked out live from the Site Indirect, Head Office Common and Indirect Settings pages.");
    r.finish(`Std_Cost_Catalog${allSites ? "_All_Sites" : "_" + (activeSite?.siteName || "").replace(/\W+/g, "_")}.pdf`);
  }

  return (
    <>
      <TopBar title="Std Cost Catalog" subtitle={`Standard cost per pole, by product and site — priced at the latest material prices${activeMonth ? " (" + activeMonth.label + ")" : ""}`} />
      <div className="content">
        {!selectedMonthId ? (
          <EmptyMonthState />
        ) : loading || !catalog ? (
          <div className="loading-block">Loading…</div>
        ) : (
          <div className="card">
            <div className="tabs">
              {catalog.map((s) => (
                <button
                  key={s.siteId}
                  className={"tab-btn" + (siteTab === s.siteId ? " active" : "")}
                  onClick={() => { setSiteTab(s.siteId); setExpanded(null); }}
                >
                  {s.siteName}
                </button>
              ))}
            </div>
            <div style={{ padding: "10px 14px 0", display: "flex", gap: 8 }}>
              <button type="button" className="btn btn-sm" onClick={() => printCatalog(false)}>Print this site (PDF)</button>
              <button type="button" className="btn btn-sm" onClick={() => printCatalog(true)}>Print all sites (PDF)</button>
            </div>
            <div className="card-desc" style={{ padding: "10px 14px 0" }}>Click a product row to see the full workings behind each figure.</div>
            <div className="card-body no-pad">
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Product</th>
                      <th>Material</th>
                      <th>Labor</th>
                      <th>Machine</th>
                      <th>Test Pole</th>
                      <th>Direct Mfg Cost</th>
                      <th>Site Petty Cash</th>
                      <th>Site Indirect</th>
                      <th>Common Share</th>
                      <th>Total Indirect</th>
                      <th>Cost excl. Finance</th>
                      <th>Finance</th>
                      <th>Std Total / Pole</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeSite?.products.map((p) => {
                      const isOpen = expanded === p.productId;
                      const product = products.find((x) => x.id === p.productId);
                      return (
                        <Fragment key={p.productId}>
                          <tr
                            onClick={() => setExpanded(isOpen ? null : p.productId)}
                            style={{ cursor: "pointer" }}
                          >
                            <td className="row-label">{isOpen ? "▾" : "▸"} {p.productName}</td>
                            <td className="mono">{fmtMoney(p.material.total)}</td>
                            <td className="mono">{fmtMoney(p.labor.total)}</td>
                            <td className="mono">{fmtMoney(p.machine.total)}</td>
                            <td className="mono">{fmtMoney(p.testPoleCharges)}</td>
                            <td className="mono" style={{ fontWeight: 700 }}>{fmtMoney(directMfg(p))}</td>
                            <td className="mono">{fmtMoney(petty(p))}</td>
                            <td className="mono">{fmtMoney(siteInd(p))}</td>
                            <td className="mono">{fmtMoney(commonInd(p))}</td>
                            <td className="mono" style={{ fontWeight: 700 }}>{fmtMoney(siteInd(p) + commonInd(p))}</td>
                            <td className="mono" style={{ fontWeight: 700 }}>{fmtMoney(p.total - finInd(p))}</td>
                            <td className="mono">{fmtMoney(finInd(p))}</td>
                            <td className="mono" style={{ fontWeight: 700 }}>{fmtMoney(p.total)}</td>
                          </tr>
                          {isOpen && (
                            <tr key={`${p.productId}-workings`}>
                              <td colSpan={13} style={{ padding: 0, background: "var(--surface-alt)" }}>
                                <Workings p={p} product={product} materials={materials} priceFor={priceFor} />
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>
    </>
  );
}

function Workings({ p, product, materials, priceFor }) {
  return (
    <div style={{ padding: 16, display: "flex", gap: 20, flexWrap: "wrap" }}>
      <WorkingsTable
        title="Material — qty × price"
        rows={[
          ...materials.map((m) => {
            const qty = product?.materials[m.id] || 0;
            const price = priceFor(m.id);
            return [m.name, `${fmtNumber(qty, 2)} ${m.uom}`, fmtMoney(price), fmtMoney(qty * price)];
          }),
          // Only present for a site with no batching plant of its own (e.g.
          // Embilipitiya) - the per-M3 truck transport surcharge, shown as its own row
          // so this breakdown still reconciles to the Material total above it, even
          // though Dashboard/Cost Summary/PDF reports show it folded into one Material
          // Cost figure (2026-09-10).
          ...(p.material.transportCost ? [["+ Transport & loading labour (from supplying site)", "", "", fmtMoney(p.material.transportCost)]] : []),
        ]}
        headers={["Material", "Qty / pole", "Price", "Cost"]}
        total={["Total", "", "", fmtMoney(p.material.total)]}
      />
      <WorkingsTable
        title="Labor — fixed std rates + incentive"
        rows={[
          ["Bending", "", "", fmtMoney(p.labor.bending)],
          ["Binding", "", "", fmtMoney(p.labor.binding)],
          ["Concreting", "", "", fmtMoney(p.labor.concreting)],
          ["Mixing (manual mixing — Batatha only)", "", "", fmtMoney(p.labor.mixing)],
          ["= Direct Labor", "", "", fmtMoney(p.labor.directLabor)],
          ["+ Quality Incentive", "", "", fmtMoney(p.labor.incentive)],
        ]}
        headers={["Component", "", "", "Amount"]}
        total={["Total", "", "", fmtMoney(p.labor.total)]}
      />
      <WorkingsTable
        title="Machine — fixed std rates"
        rows={[
          ["Line Releasing", "", "", fmtMoney(p.machine.lineReleasing)],
          ["Loading", "", "", fmtMoney(p.machine.loading)],
          ["Unloading", "", "", fmtMoney(p.machine.unloading)],
        ]}
        headers={["Component", "", "", "Amount"]}
        total={["Total", "", "", fmtMoney(p.machine.total)]}
      />
      <WorkingsTable
        title="Site Petty Cash"
        rows={[["Rs. 200,000 per tender ÷ standard tender size (Indirect Settings)", "", "", fmtMoney(petty(p))]]}
        headers={["Component", "", "", "Amount"]}
        total={["Total Site Petty Cash", "", "", fmtMoney(petty(p))]}
      />
      <WorkingsTable
        title="Site Indirect Cost"
        rows={(p.overheadSplit?.site || []).map((l) => [l.label, "", "", fmtMoney(l.amount)])}
        headers={["Component", "", "", "Amount"]}
        total={["Total Site Indirect", "", "", fmtMoney(siteInd(p))]}
      />
      <WorkingsTable
        title="Common Share of Indirect Cost (Head Office)"
        rows={(p.overheadSplit?.common || []).map((l) => [l.label, "", "", fmtMoney(l.amount)])}
        headers={["Component", "", "", "Amount"]}
        total={["Total Common Share", "", "", fmtMoney(commonInd(p))]}
      />
      <WorkingsTable
        title="Finance Cost (Head Office share)"
        rows={(p.overheadSplit?.finance || []).map((l) => [l.label, "", "", fmtMoney(l.amount)])}
        headers={["Component", "", "", "Amount"]}
        total={["Total Finance Cost", "", "", fmtMoney(finInd(p))]}
      />
      <div style={{ minWidth: 220 }}>
        <div className="donut-card-title" style={{ marginBottom: 8 }}>Test Pole</div>
        <div style={{ fontSize: 11, lineHeight: 1.7, color: "var(--ink-muted)" }}>
          <div><strong style={{ color: "var(--ink)" }}>Test Pole Charges</strong> = (Material + Direct Labor + Machine) ÷ 100</div>
          <div className="mono">({fmtMoney(p.material.total)} + {fmtMoney(p.labor.directLabor)} + {fmtMoney(p.machine.total)}) ÷ 100 = <strong>{fmtMoney(p.testPoleCharges)}</strong></div>
          <div style={{ marginTop: 8 }}><strong style={{ color: "var(--ink)" }}>Direct Mfg Cost</strong> = Material + Labor + Machine + Test Pole
            <div className="mono">= <strong>{fmtMoney(directMfg(p))}</strong></div></div>
          <div style={{ marginTop: 8 }}><strong style={{ color: "var(--ink)" }}>Total Indirect</strong> = Site Indirect + Common Share
            <div className="mono">{fmtMoney(siteInd(p))} + {fmtMoney(commonInd(p))} = <strong>{fmtMoney(siteInd(p) + commonInd(p))}</strong></div></div>
          <div style={{ marginTop: 8 }}><strong style={{ color: "var(--ink)" }}>Cost excl. Finance</strong> = Direct Mfg + Site Petty Cash + Total Indirect
            <div className="mono">= <strong>{fmtMoney(p.total - finInd(p))}</strong></div></div>
          <div style={{ marginTop: 10, paddingTop: 8, borderTop: "1px solid var(--border)" }}>
            <strong style={{ color: "var(--ink)" }}>Std Total / Pole</strong> = Cost excl. Finance + Finance Cost
            <div className="mono" style={{ marginTop: 2 }}>{fmtMoney(p.total - finInd(p))} + {fmtMoney(finInd(p))} = <strong>{fmtMoney(p.total)}</strong></div>
          </div>
        </div>
      </div>
    </div>
  );
}

function WorkingsTable({ title, headers, rows, total }) {
  return (
    <div>
      <div className="donut-card-title" style={{ marginBottom: 8 }}>{title}</div>
      <table className="data-table" style={{ fontSize: 11 }}>
        <thead>
          <tr>{headers.map((h, i) => <th key={i} style={i === 0 ? { textAlign: "left" } : undefined}>{h}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((cell, j) => <td key={j} className={j === r.length - 1 ? "mono" : undefined}>{cell}</td>)}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>{total.map((cell, j) => <td key={j} className={j === total.length - 1 ? "mono" : undefined}>{cell}</td>)}</tr>
        </tfoot>
      </table>
    </div>
  );
}
