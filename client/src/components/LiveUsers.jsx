import { useEffect, useState } from "react";
import { api } from "../api";

const ROLE = { level1: "L1", level2: "L2", admin: "Admin" };
// Every screen tells the server it is open; the Engineer and Admin see who is live.
export default function LiveUsers({ me }) {
  const [list, setList] = useState(null);
  useEffect(() => {
    let on = true;
    const ping = () => api.ping().then((d) => on && setList(d.online)).catch(() => on && setList(null));
    ping();
    const t = setInterval(ping, 20000);
    return () => { on = false; clearInterval(t); };
  }, [me]);
  if (!list) return null;
  return (
    <div className="live-box">
      <div style={{ fontWeight: 700, marginBottom: 3 }}><span className="live-dot" /> Live now: {list.length}</div>
      {list.map((u) => <div key={u.name} className="live-user">{u.name} <span>{ROLE[u.role]}{u.name === me ? " (you)" : ""}</span></div>)}
    </div>
  );
}
