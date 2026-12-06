import { useEffect, useState } from "react";
import { HashRouter, Routes, Route, Navigate, useLocation } from "react-router-dom";
import Login from "./pages/Login";
import { api } from "./api";
import { AppProvider, useApp } from "./context/AppContext";
import Sidebar from "./components/Sidebar";
import Toast from "./components/Toast";
import ConfirmDialog from "./components/ConfirmDialog";
import OngoingTenders from "./pages/OngoingTenders";
import { DailyLogPage, BedYardPage, PoleStackPage, TestResultsPage, TenderStatusPage, DeliveredPage, TenderCostsPage, DashboardPage, ProgressReportsPage, OngoingSitePage } from "./pages/SitePages";
import { ProgressProvider } from "./context/ProgressContext";
import CompletedHub from "./pages/CompletedHub";
import MaterialPrices from "./pages/MaterialPrices";
import StdCostCatalog from "./pages/StdCostCatalog";
import StdCostSettings from "./pages/StdCostSettings";
import SiteCapacity from "./pages/SiteCapacity";
import ReinforcementRequirement from "./pages/ReinforcementRequirement";
import HtsBeds from "./pages/HtsBeds";
import SiteIndirect from "./pages/SiteIndirect";
import HoCommon from "./pages/HoCommon";
import IndirectSettings from "./pages/IndirectSettings";
import Settings from "./pages/Settings";
import Logins from "./pages/Logins";
import QualityDocs from "./pages/QualityDocs";

// Production.jsx and CostSummary.jsx (the old month-by-month site production and site
// costing screens) are no longer routed - production is now recorded per tender on the
// Tender Records page. The files are left in place, unchanged, in case they are wanted back.

const SITE_ROUTES = [["daily-log", DailyLogPage], ["bed-yard", BedYardPage], ["pole-stack", PoleStackPage], ["test-results", TestResultsPage], ["tender-status", TenderStatusPage], ["tender-costs", TenderCostsPage]]
  .map(([p, C]) => <Route key={p} path={"/" + p} element={<C />} />);

function Shell() {
  const { loading, error, user } = useApp();
  const loc = useLocation();

  if (loading) {
    return <div className="loading-block" style={{ height: "100vh" }}>Loading Cost Monitoring…</div>;
  }
  if (error) {
    return (
      <div className="loading-block" style={{ height: "100vh", flexDirection: "column", gap: 8 }}>
        <div style={{ fontWeight: 700, color: "var(--red)" }}>Could not reach the server</div>
        <div>{error}</div>
        <div style={{ fontSize: 12 }}>Make sure the backend is running on port 4000.</div>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <Sidebar />
      <div className="main"><div className="page-fx" key={loc.pathname}>
        {user.role !== "admin" ? (
          <Routes>
            {SITE_ROUTES}
            <Route path="/completed-tenders" element={<DeliveredPage />} />
            <Route path="/ongoing" element={<OngoingSitePage />} />
            <Route path="*" element={<Navigate to={user.role === "level2" ? "/bed-yard" : "/daily-log"} replace />} />
          </Routes>
        ) : <Routes>
          {SITE_ROUTES}
          <Route path="/completed-tenders" element={<Navigate to="/completed" replace />} />
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/site-analysis" element={<Navigate to="/dashboard" replace />} />
          <Route path="/progress-reports" element={<ProgressReportsPage />} />
          <Route path="/" element={<Navigate to="/dashboard" replace />} />
          <Route path="/ongoing" element={<OngoingTenders />} />
          <Route path="/completed" element={<CompletedHub />} />
          <Route path="/tender-progress" element={<Navigate to="/daily-log" replace />} />
          <Route path="/tender-records" element={<Navigate to="/ongoing" replace />} />
          <Route path="/salaries" element={<Navigate to="/site-indirect" replace />} />
          <Route path="/other-costs" element={<Navigate to="/site-indirect" replace />} />
          <Route path="/petty-cash" element={<Navigate to="/site-indirect" replace />} />
          <Route path="/tender-budget" element={<Navigate to="/ongoing" replace />} />
          <Route path="/material-prices" element={<MaterialPrices />} />
          <Route path="/std-cost-catalog" element={<StdCostCatalog />} />
          <Route path="/std-cost-settings" element={<StdCostSettings />} />
          <Route path="/site-capacity" element={<SiteCapacity />} />
          <Route path="/reinforcement" element={<ReinforcementRequirement />} />
          <Route path="/hts-beds" element={<HtsBeds />} />
          <Route path="/indirect-expenses" element={<Navigate to="/site-indirect" replace />} />
          <Route path="/site-indirect" element={<SiteIndirect />} />
          <Route path="/ho-common" element={<HoCommon />} />
          <Route path="/indirect-settings" element={<IndirectSettings />} />
          <Route path="/cost-comparison" element={<Navigate to="/completed" replace />} />
          <Route path="/reports" element={<Navigate to="/ongoing" replace />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/logins" element={<Logins />} />
          <Route path="/quality-docs" element={<QualityDocs />} />
        </Routes>}</div>
      </div>
      <Toast />
      <ConfirmDialog />
    </div>
  );
}

export default function App() {
  const [user, setUser] = useState(undefined); // undefined = checking, null = not logged in
  const [error, setError] = useState("");
  useEffect(() => {
    api.me().then(setUser).catch((e) => { if (/log in/i.test(e.message)) setUser(null); else setError(e.message); });
    const out = () => setUser(null);
    const switched = (e) => setUser(e.detail); // testing shortcut: move to another login
    window.addEventListener("sb-logged-out", out);
    window.addEventListener("sb-switch-user", switched);
    return () => { window.removeEventListener("sb-logged-out", out); window.removeEventListener("sb-switch-user", switched); };
  }, []);
  if (error) return <div className="loading-block" style={{ height: "100vh", flexDirection: "column", gap: 8 }}><div style={{ fontWeight: 700, color: "var(--red)" }}>Could not reach the server</div><div>Close both app windows and start it again with “Start App.bat”. ({error})</div></div>;
  if (user === undefined) return <div className="loading-block" style={{ height: "100vh" }}>Loading…</div>;
  if (!user) return <Login onLogin={(u) => { window.location.hash = "#/"; setUser(u); }} />;
  const logout = async () => { try { await api.logout(); } finally { setUser(null); } };
  return (
    <AppProvider key={user.name} user={user} onLogout={logout}>
      <HashRouter>
        <ProgressProvider><Shell /></ProgressProvider>
      </HashRouter>
    </AppProvider>
  );
}
