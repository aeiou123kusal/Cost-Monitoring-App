const express = require("express");
const db = require("../db");
const auth = require("../lib/auth");

const presence = require("../lib/presence");
const router = express.Router();
const leave = (req) => { const u = auth.userFrom(req); if (u) presence.drop(u.id); };
const fails = new Map(); // username -> { n, until }

router.post("/login", (req, res) => {
  const state = db.load();
  const name = String(req.body?.username || "").trim().toLowerCase();
  const f = fails.get(name);
  if (f && f.until > Date.now()) return res.status(429).json({ error: "Too many wrong attempts. Wait one minute and try again." });
  const u = state.users.find((x) => x.username.toLowerCase() === name);
  if (!u || !auth.checkPassword(u, req.body?.password || "")) {
    const n = (f?.n || 0) + 1;
    fails.set(name, { n: n >= 5 ? 0 : n, until: n >= 5 ? Date.now() + 60000 : 0 });
    return res.status(401).json({ error: "Wrong user name or password" });
  }
  fails.delete(name);
  // a password login by anyone but the Admin ends the test switching on this browser
  res.setHeader("Set-Cookie", [auth.makeCookie(state, u), u.role === "admin" ? auth.testCookie(state, u) : auth.clearTestCookie()]);
  res.json(auth.publicUser(u));
});
// ---- Google sign-in: the user presses "Sign in with Google"; we check the token with Google and match the email ----
const CLIENT_ID = process.env.GOOGLE_CLIENT_ID || "";
router.get("/config", (req, res) => res.json({ googleClientId: CLIENT_ID, passwordLogin: process.env.PASSWORD_LOGIN !== "0" }));
router.post("/google", async (req, res) => {
  if (!CLIENT_ID) return res.status(503).json({ error: "Google sign-in is not set up yet" });
  try {
    const r = await fetch("https://oauth2.googleapis.com/tokeninfo?id_token=" + encodeURIComponent(String(req.body?.credential || "")));
    const t = await r.json();
    if (!r.ok || t.aud !== CLIENT_ID || String(t.email_verified) !== "true" || !(Number(t.exp) * 1000 > Date.now())) return res.status(401).json({ error: "Google sign-in failed" });
    const state = db.load();
    const email = String(t.email).toLowerCase();
    const u = state.users.find((x) => String(x.email || "").toLowerCase() === email);
    if (!u) return res.status(403).json({ error: `${t.email} has no access yet. Ask the Admin to add this email.` });
    res.setHeader("Set-Cookie", [auth.makeCookie(state, u), u.role === "admin" ? auth.testCookie(state, u) : auth.clearTestCookie()]);
    res.json(auth.publicUser(u));
  } catch (e) { res.status(502).json({ error: "Could not reach Google. Try again." }); }
});
router.get("/switch", (req, res) => res.json(auth.switcher(req) ? db.load().users.map(auth.publicUser) : []));
router.post("/switch", (req, res) => {
  const state = db.load();
  const admin = auth.switcher(req);
  if (!admin) return res.status(403).json({ error: "Log in as Admin first to switch users" });
  const u = state.users.find((x) => x.username === req.body?.username);
  if (!u) return res.status(404).json({ error: "User not found" });
  leave(req);
  res.setHeader("Set-Cookie", [auth.makeCookie(state, u), auth.testCookie(state, admin)]);
  res.json(auth.publicUser(u));
});
router.post("/logout", (req, res) => { leave(req); res.setHeader("Set-Cookie", [auth.clearCookie(), auth.clearTestCookie()]); res.json({ ok: true }); });
router.get("/me", auth.requireLogin, (req, res) => res.json(auth.publicUser(req.user)));
router.post("/password", auth.requireLogin, (req, res) => {
  const state = db.load();
  const { current, next } = req.body || {};
  if (!auth.checkPassword(req.user, current || "")) return res.status(400).json({ error: "Current password is wrong" });
  if (String(next || "").length < 8) return res.status(400).json({ error: "New password must have at least 8 characters" });
  auth.setPassword(req.user, next);
  db.save();
  res.setHeader("Set-Cookie", auth.makeCookie(state, req.user));
  res.json({ ok: true });
});

module.exports = router;
