import { useEffect, useState } from "react";
import { useApp } from "../context/AppContext";

export const THEMES = [["heritage", "Heritage - deep menu, cream canvas"], ["airy", "Airy - light floating menu, glass cards"], ["editorial", "Editorial - sharp lines, gold rules"]];
const key = (u) => "style:" + (u?.id || u?.name || "guest");

// Each person's choice is remembered on this device, per login.
export function useTheme(user) {
  const [t, setT] = useState(() => { try { return localStorage.getItem(key(user)) || "heritage"; } catch { return "olive"; } });
  useEffect(() => {
    document.documentElement.setAttribute("data-style", t);
    try { localStorage.setItem(key(user), t); } catch {}
    const m = document.querySelector('meta[name="theme-color"]');
    if (m) m.setAttribute("content", { heritage: "#1F4A45", airy: "#F2EDE4", editorial: "#12312E" }[t]);
  }, [t, user]);
  return [t, setT];
}

export default function ThemePicker() {
  const { user } = useApp();
  const [t, setT] = useTheme(user);
  return (
    <label style={{ display: "block", margin: "0 0 8px" }}>
      <span style={{ display: "block", fontSize: 10, opacity: 0.75, marginBottom: 2 }}>STYLE</span>
      <select value={t} onChange={(e) => setT(e.target.value)} style={{ width: "100%" }}>
        {THEMES.map(([v, n]) => <option key={v} value={v}>{n}</option>)}
      </select>
    </label>
  );
}
