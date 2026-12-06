import { useEffect, useRef, useState } from "react";
import { api } from "../api";

export default function Login({ onLogin }) {
  const [u, setU] = useState("");
  const [p, setP] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault(); setBusy(true); setErr("");
    try { onLogin(await api.login(u, p)); } catch (x) { setErr(x.message); setBusy(false); }
  }
  const [cfg, setCfg] = useState(null);
  const gbtn = useRef(null);
  useEffect(() => { api.authConfig().then(setCfg).catch(() => setCfg({ googleClientId: "", passwordLogin: true })); }, []);
  useEffect(() => {
    if (!cfg?.googleClientId) return;
    const go = () => {
      if (!window.google || !gbtn.current) return;
      window.google.accounts.id.initialize({ client_id: cfg.googleClientId, callback: async (r) => { setErr(""); try { onLogin(await api.googleLogin(r.credential)); } catch (x) { setErr(x.message); } } });
      window.google.accounts.id.renderButton(gbtn.current, { theme: "outline", size: "large", width: 300, text: "signin_with" });
    };
    if (window.google) return go();
    const s = document.createElement("script"); s.src = "https://accounts.google.com/gsi/client"; s.async = true; s.onload = go; document.head.appendChild(s);
  }, [cfg]);
  const input = { width: "100%", marginTop: 4, padding: 8 };
  return (
    <div style={{ height: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: "var(--navy-900)" }}>
      <form onSubmit={submit} className="modal-dialog" style={{ maxWidth: 340 }}>
        <div className="modal-title">SENAKA BUILDERS (PVT) LTD</div>
        <div className="modal-message">PS Pole Cost Monitoring — please log in</div>
        {cfg?.googleClientId && <div style={{ marginTop: 14, display: "flex", justifyContent: "center" }} ref={gbtn} />}
        {cfg?.googleClientId && cfg.passwordLogin && <div style={{ textAlign: "center", margin: "10px 0 0", color: "var(--ink-muted)", fontSize: 12 }}>or use a user name and password</div>}
        {(!cfg || cfg.passwordLogin) && <>
        <label style={{ display: "block", marginTop: 12 }}>User name<input className="cell-input" style={input} autoFocus autoComplete="username" value={u} onChange={(e) => setU(e.target.value)} /></label>
        <label style={{ display: "block", marginTop: 8 }}>Password<input className="cell-input" style={input} type="password" autoComplete="current-password" value={p} onChange={(e) => setP(e.target.value)} /></label>
        </>}
        {err && <div style={{ color: "var(--red)", marginTop: 8 }}>{err}</div>}
        {(!cfg || cfg.passwordLogin) && <div className="modal-actions"><button className="btn btn-primary" disabled={busy || !u || !p}>Log in</button></div>}
      </form>
    </div>
  );
}

export function PasswordDialog({ onClose }) {
  const [f, setF] = useState({ current: "", next: "", again: "" });
  const [msg, setMsg] = useState("");
  const [done, setDone] = useState(false);
  async function submit(e) {
    e.preventDefault();
    if (f.next !== f.again) return setMsg("The two new passwords are different");
    try { await api.changePassword(f.current, f.next); setDone(true); setMsg("Password changed"); } catch (x) { setMsg(x.message); }
  }
  return (
    <div className="modal-overlay" onClick={onClose}>
      <form className="modal-dialog" style={{ color: "var(--ink)" }} onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <div className="modal-title">Change my password</div>
        {!done && [["current", "Current password"], ["next", "New password (at least 8 characters)"], ["again", "New password again"]].map(([k, l]) => <label key={k} style={{ display: "block", marginTop: 8 }}>{l}<input type="password" className="cell-input" style={{ width: "100%", marginTop: 2 }} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></label>)}
        {msg && <div style={{ marginTop: 8, color: done ? "var(--green)" : "var(--red)" }}>{msg}</div>}
        <div className="modal-actions"><button type="button" className="btn" onClick={onClose}>Close</button>{!done && <button className="btn btn-primary">Save</button>}</div>
      </form>
    </div>
  );
}
