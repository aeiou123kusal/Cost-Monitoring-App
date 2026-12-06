import { useEffect, useState } from "react";
import { api } from "../api";
import { useApp } from "../context/AppContext";

const BASE_HELP = {
  level1: "Own site only: daily log, bed yard, test results",
  level2: "All sites, plus approving bed line releases",
  admin: "Everything, including prices and costs",
};

export default function Logins() {
  const { showToast, confirmAction } = useApp();
  const [data, setData] = useState({ users: [], levels: [], sites: [] });
  const [f, setF] = useState({ username: "", password: "", level: "level1", siteId: "" });
  const [nl, setNl] = useState({ name: "", base: "level1" });
  const [reset, setReset] = useState({});
  const load = () => api.users().then(setData).catch((e) => showToast(e.message, "error"));
  useEffect(() => { load(); }, []);
  const lv = data.levels.find((l) => l.id === f.level);
  const need = async (p, ok) => { try { await p; if (ok) showToast(ok); load(); } catch (e) { showToast(e.message, "error"); } };

  return (
    <div>
      <div className="card">
        <div className="card-header"><div><div className="card-title">Create a new login</div><div className="card-desc">Pick an access level, or make a new one below.</div></div></div>
        <div className="card-body" style={{ display: "grid", gap: 8, gridTemplateColumns: "repeat(auto-fit,minmax(190px,1fr))", alignItems: "end" }}>
          <label>User name<input value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} style={{ width: "100%" }} /></label>
          <label>Password (8+ characters)<input type="text" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} style={{ width: "100%" }} /></label>
          <label>Access level
            <select value={f.level} onChange={(e) => setF({ ...f, level: e.target.value })} style={{ width: "100%" }}>
              {data.levels.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            </select>
          </label>
          {lv?.base === "level1" && (
            <label>Site
              <select value={f.siteId} onChange={(e) => setF({ ...f, siteId: e.target.value })} style={{ width: "100%" }}>
                <option value="">Choose site</option>
                {data.sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </label>
          )}
          <button className="btn btn-primary" onClick={() => need(api.addUser(f).then(() => setF({ username: "", password: "", level: f.level, siteId: "" })), "Login created")}>Create login</button>
        </div>
        {lv && <div className="card-body" style={{ paddingTop: 0, fontSize: 12, color: "var(--ink-muted)" }}>This level can do: {BASE_HELP[lv.base]}.</div>}
      </div>

      <div className="card">
        <div className="card-header"><div><div className="card-title">Create a new access level</div><div className="card-desc">Give it a name and choose what it can do. Example: "Site Supervisor" works like Level 1.</div></div></div>
        <div className="card-body" style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "end" }}>
          <label>Level name<input value={nl.name} onChange={(e) => setNl({ ...nl, name: e.target.value })} /></label>
          <label>Works like
            <select value={nl.base} onChange={(e) => setNl({ ...nl, base: e.target.value })}>
              {Object.keys(BASE_HELP).map((b) => <option key={b} value={b}>{BASE_HELP[b]}</option>)}
            </select>
          </label>
          <button className="btn" onClick={() => need(api.addLevel(nl).then(() => setNl({ name: "", base: nl.base })), "Access level created")}>Add level</button>
        </div>
      </div>

      <div className="card">
        <div className="card-header"><div className="card-title">All logins ({data.users.length})</div><a className="btn btn-sm" href="/api/backup" download title="One ZIP with all your data, to keep on your own computer">Download backup of all data</a></div>
        <div className="card-body no-pad table-wrap">
          <table className="data-table">
            <thead><tr><th>User</th><th>Access level</th><th>Site</th><th>Google email</th><th>New password</th><th></th></tr></thead>
            <tbody>
              {data.users.map((u) => (
                <tr key={u.id}>
                  <td>{u.username}</td><td style={{ textAlign: "left" }}>{u.levelName}</td>
                  <td style={{ textAlign: "left" }}>{u.siteId ? (data.sites.find((s) => s.id === u.siteId)?.name || u.siteId) : "All sites"}</td>
                  <td><input defaultValue={u.email} placeholder="name@gmail.com" style={{ width: 190 }} onBlur={(e) => { if (e.target.value.trim().toLowerCase() !== (u.email || "")) need(api.setUserEmail(u.id, e.target.value), "Email saved"); }} /></td>
                  <td><input value={reset[u.id] || ""} placeholder="8+ characters" onChange={(e) => setReset({ ...reset, [u.id]: e.target.value })} style={{ width: 130 }} />{" "}
                    <button className="btn btn-sm" onClick={() => need(api.resetUserPassword(u.id, reset[u.id] || "").then(() => setReset({ ...reset, [u.id]: "" })), "Password changed")}>Set</button></td>
                  <td><button className="btn btn-sm btn-danger" onClick={async () => { if (await confirmAction({ title: "Remove login", message: `Remove ${u.username}? They will no longer be able to log in.`, confirmLabel: "Remove", danger: true })) need(api.removeUser(u.id), "Login removed"); }}>Remove</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
