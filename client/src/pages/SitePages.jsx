import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import TopBar from "../components/TopBar";
import { useApp } from "../context/AppContext";
import { useProgress } from "../context/ProgressContext";
import DailyLog from "./DailyLog";
import BedYard from "./BedYard";
import PoleStack from "./PoleStack";
import TestResults from "./TestResults";
import TenderStatus from "./TenderStatus";
import DeliveredTenders from "./DeliveredTenders";
import TenderCosts from "./TenderCosts";
import SiteDashboard from "./SiteDashboard";
import SiteReports from "./SiteReports";
import SiteOngoing from "./SiteOngoing";
import CompletedDelivery from "./CompletedDelivery";

function Page({ title, subtitle, withArchived, children }) {
  const app = useApp();
  const { data, setData } = useProgress();
  // archived tenders are hidden from the daily screens
  const view = data && !withArchived ? { ...data, tenders: data.tenders.filter((t) => !t.progress.archivedAt) } : data;
  return (
    <>
      <TopBar title={title} subtitle={subtitle} />
      <div className="content"><div className="card tp"><div className="card-body">
        {!view ? <div className="loading-block">Loading…</div> : children({ data: view, setData, showToast: app.showToast, confirmAction: app.confirmAction, user: app.user })}
      </div></div></div>
    </>
  );
}

export function DailyLogPage() {
  const { state, key } = useLocation();
  return <Page title="Daily Manufacturing Logs" subtitle="Record each day's casting, or why there was no production">{(p) => <DailyLog key={key} {...p} prefill={state?.prefill} />}</Page>;
}
export function BedYardPage() {
  const go = useNavigate();
  return <Page title="Bed Yard" subtitle="Filled automatically from the daily logs">{(p) => <BedYard {...p} onTest={(focus) => go("/test-results", { state: { focus } })} />}</Page>;
}
export const PoleStackPage = () => <Page title="Pole Stack" subtitle="Released poles (finished goods) → external test → delivery">{(p) => <PoleStack {...p} />}</Page>;
export function TestResultsPage() {
  const { state, key } = useLocation();
  return <Page title="Test Results" subtitle="Cube, internal and external tests">{(p) => <TestResults key={key} {...p} focus={state?.focus} />}</Page>;
}
export function TenderStatusPage() {
  const go = useNavigate();
  return <Page title="Tender Status" subtitle="Day plan, where every pole is, and what comes next">{(p) => <TenderStatus {...p} go={go} onLog={(siteId, tenderId, date) => go("/daily-log", { state: { prefill: { siteId, tenderId, date } } })} />}</Page>;
}
export const DeliveredPage = () => <Page title="Completed Tenders" subtitle="All poles released: arrange delivery, print the delivery report, delivered tenders" withArchived>{(p) => <CompletedDelivery {...p} />}</Page>;
export const OngoingSitePage = () => <Page title="Ongoing Tenders" subtitle="Record the site actuals to date and print the progress report for the meeting">{(p) => <SiteOngoing {...p} />}</Page>;
export const TenderCostsPage = () => <Page title="Tender Costs" subtitle="Site cost record, due once all poles of a tender are cast" withArchived>{(p) => <TenderCosts {...p} />}</Page>;
export const DashboardPage = () => <Page title="Dashboard" subtitle="Live picture of all sites" withArchived>{(p) => <SiteDashboard {...p} />}</Page>;
export const ProgressReportsPage = () => <Page title="Reports" subtitle="Test results, monthly production, bed yard and progress reports" withArchived>{(p) => <SiteReports {...p} />}</Page>;
