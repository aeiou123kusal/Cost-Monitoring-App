// Start-up for the online server (free host). Order:
//  1. bring back everything from the online database (if DATABASE_URL is set)
//  2. first ever start: copy in the starting data (db.seed.json and the document folders)
//  3. start copying every change to the online database
const fs = require("fs"), path = require("path");
const P = require("./lib/paths");
(async () => {
  let pool = null;
  if (P.dataDir) {
    fs.mkdirSync(P.dataDir, { recursive: true });
    if (process.env.DRIVE_BRIDGE_URL) await require("./lib/drivebridge").restore(P.dataDir);
    else if (process.env.DATABASE_URL) {
      const { Pool } = require("pg");
      const local = /localhost|127\.0\.0\.1/.test(process.env.DATABASE_URL);
      pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: local ? false : { rejectUnauthorized: false }, max: 3 });
      await require("./lib/mirror").restore(pool, P.dataDir);
    }
    if (!fs.existsSync(P.dbFile)) {
      const seed = path.join(__dirname, "db.seed.json");
      if (fs.existsSync(seed)) { fs.copyFileSync(seed, P.dbFile); console.log("First start: starting data copied to", P.dbFile); }
    }
    for (const n of ["test-reports", "quality-docs"]) {
      const to = P.files(n), from = path.join(__dirname, "data", n);
      if (!fs.existsSync(to)) { fs.mkdirSync(to, { recursive: true }); if (fs.existsSync(from)) fs.cpSync(from, to, { recursive: true }); }
    }
    if (process.env.DRIVE_BRIDGE_URL) require("./lib/drivebridge").start(P.dataDir);
    else if (pool) await require("./lib/mirror").start(pool, P.dataDir);
  }
  require("./index.js");
})().catch((e) => { console.error("Could not start:", e); process.exit(1); });
