import { useEffect, useState } from "react";
import { NavLink } from "react-router-dom";
import { useApp } from "../context/AppContext";
import ThemePicker from "./ThemePicker";
import { useProgress, badges } from "../context/ProgressContext";
import TestSwitch from "./TestSwitch";
import LiveUsers from "./LiveUsers";
import { PasswordDialog } from "../pages/Login";

const ROLE = { level1: "Level-1", level2: "Level-2", admin: "Admin" };

const SITE_ITEMS = [
  { to: "/daily-log", icon: "✎", label: "Daily Manufacturing Logs" },
  { to: "/bed-yard", icon: "≡", label: "Bed Yard" },
  { to: "/pole-stack", icon: "▥", label: "Pole Stack" },
  { to: "/test-results", icon: "✔", label: "Test Results" },
  { to: "/tender-status", icon: "◔", label: "Tender Status" },
  { to: "/tender-costs", icon: "₨", label: "Tender Costs" },
  { to: "/ongoing", icon: "▦", label: "Ongoing Tenders" },
  { to: "/completed-tenders", icon: "★", label: "Completed Tenders" },
];
const ADMIN_SITE_ITEMS = [
  { to: "/progress-reports", icon: "⎙", label: "Reports" },
];

const NAV_SECTIONS = [
  {
    label: "Tenders",
    items: [
      { to: "/ongoing", icon: "▦", label: "Ongoing Tenders" },
      { to: "/completed", icon: "✓", label: "Completed Tenders" },
    ],
  },
  {
    label: "Prices & Costs",
    items: [
      { to: "/material-prices", icon: "⛰", label: "Material Prices" },
    ],
  },
  {
    label: "Indirect Expenses",
    items: [
      { to: "/site-indirect", icon: "∑", label: "Site Indirect Expenses" },
      { to: "/ho-common", icon: "⌂", label: "Head Office Common Expenses" },
      { to: "/indirect-settings", icon: "%", label: "Indirect Settings" },
    ],
  },
  {
    label: "Standard Costing",
    items: [
      { to: "/std-cost-catalog", icon: "▤", label: "Std Cost Catalog" },
      { to: "/std-cost-settings", icon: "⚒", label: "Std Cost Rates" },
      { to: "/site-capacity", icon: "▦", label: "Site Capacity" },
      { to: "/reinforcement", icon: "▧", label: "Reinforcement Requirement" },
      { to: "/hts-beds", icon: "≋", label: "HTS Bed Wastage" },
    ],
  },
  {
    label: "Admin",
    items: [{ to: "/settings", icon: "⚙", label: "Conversions" }, { to: "/quality-docs", icon: "✓", label: "Quality Documents" }, { to: "/logins", icon: "☻", label: "Logins & Access" }],
  },
];

export default function Sidebar() {
  const { user, onLogout } = useApp();
  const [pw, setPw] = useState(false);
  const [open, setOpen] = useState(false);
  const [install, setInstall] = useState(null);
  useEffect(() => { const h = (e) => { e.preventDefault(); setInstall(e); }; window.addEventListener("beforeinstallprompt", h); return () => window.removeEventListener("beforeinstallprompt", h); }, []);
  const progress = useProgress();
  const counts = badges(progress?.data, user.role);
  const site = { label: "Site Operations", items: user.role === "admin" ? [...SITE_ITEMS.filter((x) => x.to !== "/completed-tenders" && x.to !== "/ongoing"), ...ADMIN_SITE_ITEMS] : SITE_ITEMS };
  const sections = user.role === "admin" ? [{ label: "Overview", items: [{ to: "/dashboard", icon: "◉", label: "Dashboard" }] }, NAV_SECTIONS[0], site, ...NAV_SECTIONS.slice(1)] : [site];
  return (
    <>
    <button className="menu-btn" onClick={() => setOpen(!open)} aria-label="Menu">{open ? "✕" : "☰"}</button>
    <aside className={"sidebar" + (open ? " open" : "")} onClick={(e) => { if (e.target.closest("a")) setOpen(false); }}>
      <div className="brand">
        <div className="brand-name">SENAKA BUILDERS (PVT) LTD</div>
        <div className="brand-sub">PS Pole Cost Monitoring</div>
      </div>

      <LiveUsers me={user.name} />

      {sections.map((section) => (
        <div key={section.label}>
          <div className="nav-group-label">{section.label}</div>
          {section.items.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === "/"}
              className={({ isActive }) => "nav-link" + (isActive ? " active" : "")}
            >
              <span className="nav-icon">{item.icon}</span>
              {item.label}
              {counts[item.to] > 0 && <span style={{ marginLeft: "auto", background: "#B5573A", color: "#fff", borderRadius: 9, padding: "0 7px", fontSize: 11, fontWeight: 700 }}>{counts[item.to]}</span>}
            </NavLink>
          ))}
        </div>
      ))}

      <div className="sidebar-footer">
        <ThemePicker />
        <TestSwitch />
        <div><strong>{user.name}</strong> · {ROLE[user.role]}{user.siteId ? "" : " · All sites"}</div>
        <div style={{ display: "flex", gap: 6, marginTop: 6 }}><button className="btn btn-sm" onClick={onLogout}>Log out</button><button className="btn btn-sm" onClick={() => setPw(true)}>Password</button></div>
        {install && <button className="btn btn-sm" style={{ marginTop: 6 }} onClick={async () => { install.prompt(); await install.userChoice; setInstall(null); }}>Install app on this device</button>}
      </div>
      {pw && <PasswordDialog onClose={() => setPw(false)} />}
    </aside>
    </>
  );
}
