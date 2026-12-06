// Where the app keeps its changing data. Normal PC use: inside the app folder (as before).
// Online server: set DATA_DIR to a permanent disk (for example /data) and everything lives there.
const path = require("path");
const ROOT = path.join(__dirname, "..");
const D = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : null;
module.exports = {
  dataDir: D,
  dbFile: D ? path.join(D, "db.json") : path.join(ROOT, "db.json"),
  files: (name) => (D ? path.join(D, name) : path.join(ROOT, "data", name)), // test-reports, quality-docs
  backups: D ? path.join(D, "backups") : path.join(ROOT, "backups"),
};
