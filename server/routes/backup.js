// Admin only: one ZIP with all data (db.json, test reports, quality documents) to keep a copy on your own computer.
const express = require("express"), fs = require("fs"), path = require("path");
const zip = require("../lib/zip"), P = require("../lib/paths"), db = require("../db");
const router = express.Router();
router.get("/", (req, res) => {
  db.load();
  const files = [{ name: "db.json", data: fs.readFileSync(P.dbFile) }];
  for (const n of ["test-reports", "quality-docs"]) {
    const d = P.files(n);
    for (const rel of require("../lib/mirror").walk(d)) files.push({ name: `${n}/${rel}`, data: fs.readFileSync(path.join(d, rel)) });
  }
  res.setHeader("Content-Type", "application/zip");
  res.setHeader("Content-Disposition", `attachment; filename="senaka-backup-${new Date().toISOString().slice(0, 10)}.zip"`);
  res.send(zip(files));
});
module.exports = router;
