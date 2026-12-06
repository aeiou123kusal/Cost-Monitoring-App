// Keeps a permanent copy of the data folder in a free online Postgres database (Neon).
// The app still reads and writes ordinary files; this copies every change into the database
// within a few seconds, and on start-up puts everything back. So a free host that forgets its
// disk when it sleeps or restarts loses nothing.
const fs = require("fs"), path = require("path");

function walk(dir, base = dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, base, out); else out.push(path.relative(base, p).split(path.sep).join("/"));
  }
  return out;
}

async function restore(pool, dir) {
  await pool.query("CREATE TABLE IF NOT EXISTS blobs (path text, data bytea, updated timestamptz)");
  await pool.query("CREATE UNIQUE INDEX IF NOT EXISTS blobs_path_key ON blobs (path)");
  const r = await pool.query("SELECT path, data FROM blobs");
  for (const row of r.rows) {
    const f = path.join(dir, row.path);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, row.data);
  }
  console.log(`Restored ${r.rows.length} file(s) from the online database`);
  return r.rows.length;
}

function start(pool, dir, every = 3000) {
  const known = new Map(); // relative path -> "mtime:size" last saved
  let busy = false;
  async function scan() {
    if (busy) return; busy = true;
    try {
      const now = new Set(walk(dir));
      for (const rel of now) {
        const st = fs.statSync(path.join(dir, rel)), sig = st.mtimeMs + ":" + st.size;
        if (known.get(rel) === sig) continue;
        await pool.query("INSERT INTO blobs(path,data,updated) VALUES($1,$2,now()) ON CONFLICT (path) DO UPDATE SET data=EXCLUDED.data, updated=now()", [rel, fs.readFileSync(path.join(dir, rel))]);
        known.set(rel, sig);
      }
      for (const rel of [...known.keys()]) if (!now.has(rel)) { await pool.query("DELETE FROM blobs WHERE path=$1", [rel]); known.delete(rel); }
    } catch (e) { console.error("Online copy failed (will retry):", e.message); }
    busy = false;
  }
  const timer = setInterval(scan, every);
  const stop = async () => { clearInterval(timer); for (let i = 0; i < 20 && busy; i++) await new Promise((r) => setTimeout(r, 200)); await scan(); try { await pool.end(); } catch (e) {} process.exit(0); };
  process.on("SIGTERM", stop); process.on("SIGINT", stop);
  return scan();
}
module.exports = { restore, start, walk };
