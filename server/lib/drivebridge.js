// Keeps the data folder saved in the owner's Google Drive through a small Apps Script web app.
// Same job as mirror.js (Neon): restore on start, then copy every change within a few seconds.
const fs = require("fs"), path = require("path");
const { walk } = require("./mirror");
const URL_ = process.env.DRIVE_BRIDGE_URL, SECRET = process.env.DRIVE_BRIDGE_SECRET;

async function call(body, tries = 3) {
  let last;
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(URL_, { method: "POST", redirect: "follow", headers: { "Content-Type": "text/plain" }, body: JSON.stringify({ secret: SECRET, ...body }) });
      const j = await r.json();
      if (j.error) throw new Error(j.error);
      return j;
    } catch (e) { last = e; await new Promise((x) => setTimeout(x, 1500 * (i + 1))); }
  }
  throw last;
}

const restored = new Map();
async function restore(dir) {
  const { files } = await call({ action: "list" });
  for (const f of files) {
    const { data } = await call({ action: "get", path: f.path });
    if (data == null) continue;
    const to = path.join(dir, f.path);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.writeFileSync(to, Buffer.from(data, "base64"));
    const st = fs.statSync(to); restored.set(f.path, st.mtimeMs + ":" + st.size);
  }
  console.log(`Restored ${files.length} file(s) from Google Drive`);
  return files.length;
}

function start(dir, every = 5000) {
  const known = new Map(restored); let busy = false; // files just restored are already saved
  async function scan() {
    if (busy) return; busy = true;
    try {
      const now = new Set(walk(dir));
      for (const rel of now) {
        const st = fs.statSync(path.join(dir, rel)), sig = st.mtimeMs + ":" + st.size;
        if (known.get(rel) === sig) continue;
        await call({ action: "put", path: rel, data: fs.readFileSync(path.join(dir, rel)).toString("base64") });
        known.set(rel, sig);
      }
      for (const rel of [...known.keys()]) if (!now.has(rel)) { await call({ action: "delete", path: rel }); known.delete(rel); }
    } catch (e) { console.error("Google Drive copy failed (will retry):", e.message); }
    busy = false;
  }
  const timer = setInterval(scan, every);
  const stop = async () => { clearInterval(timer); for (let i = 0; i < 40 && busy; i++) await new Promise((r) => setTimeout(r, 250)); await scan(); process.exit(0); };
  process.on("SIGTERM", stop); process.on("SIGINT", stop);
}
module.exports = { restore, start, call };
