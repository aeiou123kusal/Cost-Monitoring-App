import { useEffect, useState } from "react";
import { api } from "../api";
import { useApp } from "../context/AppContext";

// TESTING ONLY: move between logins from a drop-down list (grows with the number of logins).
// Shows nothing unless the server allows it (Admin's browser).
export default function TestSwitch() {
  const { user, showToast } = useApp();
  const [users, setUsers] = useState([]);
  useEffect(() => { api.switchList().then(setUsers).catch(() => setUsers([])); }, [user.name]);
  if (!users.length) return null;
  const go = async (name) => { if (!name || name === user.name) return; try { window.dispatchEvent(new CustomEvent("sb-switch-user", { detail: await api.switchUser(name) })); } catch (e) { showToast(e.message, "error"); } };
  const ordered = [...users].sort((a, b) => (a.role === "admin" ? -1 : b.role === "admin" ? 1 : a.name.localeCompare(b.name)));
  return (
    <div style={{ margin: "8px 0", padding: 6, border: "1px dashed #D98B6A", borderRadius: 6 }}>
      <div style={{ fontSize: 11, color: "#D98B6A", fontWeight: 700, marginBottom: 4 }}>TEST MODE - switch login</div>
      <select value={user.name} onChange={(e) => go(e.target.value)} style={{ width: "100%", fontSize: 12, padding: "4px 6px" }}>
        {ordered.map((u) => <option key={u.name} value={u.name}>{u.name} - {u.role === "admin" ? "Admin" : u.role === "level2" ? "Level 2" : "Level 1"}{u.siteId ? ` (${u.siteId})` : ""}</option>)}
      </select>
    </div>
  );
}
