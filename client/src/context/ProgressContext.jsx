import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { api } from "../api";
import { useApp } from "./AppContext";

// Site operations data (logs, beds, stack, tests), shared by the menu badges and the pages.
const Ctx = createContext(null);
export function ProgressProvider({ children }) {
  const { showToast } = useApp();
  const [data, setData] = useState(null);
  const { pathname } = useLocation();
  const load = useCallback(() => api.progress().then(setData).catch((e) => showToast(e.message, "error")), [showToast]);
  useEffect(() => { load(); }, [pathname]); // fresh data on every menu change
  useEffect(() => { const t = setInterval(load, 60000); return () => clearInterval(t); }, [load]); // and every minute (new approvals)
  return <Ctx.Provider value={{ data, setData }}>{children}</Ctx.Provider>;
}
export const useProgress = () => useContext(Ctx);

// where a tender stands on the way to delivery
export function tenderReadiness(t, data) {
  const at = Object.values(t.places || {});
  const n = (l) => at.filter((p) => p.loc === l).length;
  const pr = t.progress;
  if (pr.delivery) return { code: "delivered", text: `Delivered ${pr.delivery.date}` };
  if (!t.castingDone) return { code: "casting", text: `${t.remaining} pole(s) still to cast` };
  if (n("bed")) return { code: "bed", text: `${n("bed")} pole(s) still in the beds` };
  if (n("unplaced")) return { code: "unplaced", text: `${n("unplaced")} cast pole(s) have no release recorded (ask the Admin)` };
  if (!t.maturityDate || data.today < t.maturityDate) return { code: "curing", text: `Last pole matures on ${t.maturityDate}` };
  if (!pr.externalTest) return { code: "forTest", text: "Ready for external testing" };
  if (pr.externalTest.result !== "pass") return { code: "failed", text: "External test FAILED - delivery blocked" };
  const gone = (pr.loads || []).reduce((a, l) => a + l.serials.length, 0);
  return { code: "forDelivery", text: gone ? `Loading: ${gone} of ${t.castSerials.length - 1} poles dispatched` : "Ready to deliver - load the vehicles" };
}

// cube results that are due: a first result from 7 days, and a result at 28 days or above (not needed once 50 is reached)
export const pendingCubes = (data) => data.tenders.filter((t) => !t.progress.delivery).flatMap((t) => t.poles.flatMap((p) => {
  if (p.strength !== "pending") return [];
  const stage = p.age >= 28 ? "28-day" : p.age >= 7 && !p.tests.some((x) => x.ageAtTest >= 7) ? (p.age >= 14 ? "14-28 day" : "7-14 day") : null;
  return stage ? [{ tender: t, serial: p.serial, castDate: p.castDate, stage, due: stage === "28-day" ? p.due28 : p.due7 }] : [];
}));

export const costState = (t) => {
  if (t.siteCost?.status === "accepted") return { code: "accepted", text: "Accepted into costing", ink: "#566A3A", bg: "#e3f7ea" };
  if (t.siteCost?.status === "submitted") return { code: "submitted", text: "Submitted - waiting for Admin", ink: "#4F6B7A", bg: "#E3ECF1" };
  if (!t.castingDone) return { code: "casting", text: `Opens after casting (${t.remaining} pole(s) left)`, ink: "#5b6472", bg: "#f1f3f6" };
  if (t.siteCost?.status === "returned") return { code: "pending", text: "COST PENDING - returned for correction", ink: "#c0392b", bg: "#fdecea" };
  return { code: "pending", text: t.siteCost ? "COST PENDING - draft saved" : "COST PENDING", ink: "#A8502F", bg: "#fff4e0" };
};

// numbers shown beside the menu items: what this user has to act on
export function badges(data, role) {
  if (!data) return {};
  const lines = data.yard.beds.flatMap((b) => b.lines.filter((l) => l.poles.length));
  const stages = data.tenders.filter((t) => !t.progress.archivedAt).map((t) => tenderReadiness(t, data).code);
  const c = (x) => stages.filter((s) => s === x).length;
  return {
    "/daily-log": Object.values(data.missing).reduce((a, m) => a + m.dates.length, 0),
    "/bed-yard": (role !== "level2" ? lines.filter((l) => l.approval).length : 0) + (role !== "level1" ? lines.filter((l) => !l.approval && l.status === "ready").length : 0),
    "/pole-stack": role !== "level2" ? c("forDelivery") : 0,
    "/tender-costs": role === "level1" ? data.tenders.filter((t) => costState(t).code === "pending").length : role === "admin" ? data.tenders.filter((t) => costState(t).code === "submitted").length : 0,
    "/test-results": pendingCubes(data).length + (role === "level2" ? c("forTest") : 0),
  };
}
