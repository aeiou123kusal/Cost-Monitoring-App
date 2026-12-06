const express = require("express");
const cors = require("cors");
const path = require("path");

const app = express();
app.set("trust proxy", 1);
const PORT = process.env.PORT || 4000;

app.use(cors());
app.use(express.json());

const auth = require("./lib/auth");
app.use("/api/auth", require("./routes/auth"));
app.get("/api/health", (req, res) => res.json({ ok: true }));
// Everything below needs a login. Tender Progress is open to all levels (it limits itself by level and site);
// every other screen (prices, indirect expenses, costing, tenders) is for the Admin only.
app.use("/api", auth.requireLogin);
app.use("/api/progress", require("./routes/progress"));
app.use("/api", auth.requireRole("admin"));

app.use("/reinforcement-drawings", auth.requireLogin, auth.requireRole("admin"), express.static(path.join(__dirname, "data", "reinforcement-drawings")));

app.use("/api/users", require("./routes/users"));
app.use("/api/backup", require("./routes/backup"));
app.use("/api/quality-docs", require("./routes/qualityDocs"));
app.use("/api/months", require("./routes/months"));
app.use("/api/reference", require("./routes/reference"));
app.use("/api/material-prices", require("./routes/materialPrices"));
app.use("/api/incentives", require("./routes/incentives"));
app.use("/api/production", require("./routes/production"));
app.use("/api/petty-cash", require("./routes/pettyCash"));
app.use("/api/salaries", require("./routes/salaries"));
app.use("/api/other-costs", require("./routes/otherCosts"));
app.use("/api/summary", require("./routes/summary"));
app.use("/api/std-cost", require("./routes/stdCost"));
app.use("/api/settings", require("./routes/settings"));
app.use("/api/transport-settings", require("./routes/transportSettings"));
app.use("/api/tenders", require("./routes/tenders"));
app.use("/api/tender-entries", require("./routes/tenderEntries"));
app.use("/api/indirect-setup", require("./routes/indirectSetup"));
app.use("/api/indirect-expenses", require("./routes/indirectExpenses"));
app.use("/api/site-capacity", require("./routes/siteCapacity"));
app.use("/api/dashboard", require("./routes/dashboard"));

// Phones and other PCs: serve the built app (client/dist) from this same server (2026-12-06).
const dist = path.join(__dirname, "..", "client", "dist");
if (require("fs").existsSync(path.join(dist, "index.html"))) {
  app.use(express.static(dist));
  app.get(/^\/(?!api\/|reinforcement-drawings\/).*/, (req, res) => res.sendFile(path.join(dist, "index.html")));
}

app.listen(PORT, "0.0.0.0", () => {
  console.log(`Cost Monitoring API listening on http://localhost:${PORT}`);
  const nets = require("os").networkInterfaces();
  Object.values(nets).flat().filter((n) => n && n.family === "IPv4" && !n.internal).forEach((n) => console.log(`Phones on the same Wi-Fi can open: http://${n.address}:${PORT}`));
});
