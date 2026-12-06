// Logins and access levels (2026-12-03).
//   level1 : own site only - daily logs, bed yard (view), test results. No prices, costs or other sites.
//   level2 : level1 for all sites + bed line release approvals.
//   admin  : everything.
// Passwords are stored only as salted scrypt hashes (state.users). The session is a signed, HttpOnly cookie.
const crypto = require("crypto");
const db = require("../db");
const presence = require("./presence");

const COOKIE = "sb_session";
const HOURS = 12;
const SECURE = process.env.COOKIE_SECURE === "1" ? "; Secure" : ""; // set on the online (https) server
const SEED_USERS = [
  { id: 1, username: "Pradeepa", role: "level1", siteId: "godagama", salt: "6c4360ab30d9665f5b588922a2b5a60a", hash: "446d565e5914a17206245a38120c8c2c9e827bee0ac5a974822e160db9934bbe" },
  { id: 2, username: "Gayan", role: "level1", siteId: "balangoda", salt: "45a4d7d6f1a9bc8986fb19b9929f3f7e", hash: "ecebe21b3ced8d3f816f3805e75d944a95205e71e970a8f867efa62c4476141d" },
  { id: 3, username: "Ashan", role: "level1", siteId: "batatha", salt: "2dca4bcfe83d0288966fa38c25a40e33", hash: "323f3f5ba1371e856c4230c11d8aefea316cd4e8c3ee16b85fbd837be027dfae" },
  { id: 4, username: "Kasuni", role: "level1", siteId: "kanabandi_ara", salt: "ddbc91cbf1db2bcb5f70eace4837665d", hash: "c8388e310227528aa6d6536325c201b964cbc4ac63206d9969c83011ef335b48" },
  { id: 5, username: "Deshani", role: "level1", siteId: "embilipitiya", salt: "f8f330f315adad5f4d927012c89c7f14", hash: "10b367194dcd65f8cf6796238ab1182f4db1132faae875025066378266b2a292" },
  { id: 6, username: "Sewmini", role: "level2", siteId: null, salt: "740ff2e24bc83ab7efead457671a769c", hash: "f48519ef7abff78bbb9196983e5f7e2549fcef1d4de084f9f017d9d029688594" },
  { id: 7, username: "Kusal", role: "admin", siteId: null, salt: "70eac04a63a33b9cb144209f757a78a3", hash: "aa8575785f1e7571ecfc7f60698aebf4fbffe4798db4efbe5c7d6969a4a1a68f" },
];

function migrateUsers(st) {
  let ch = false;
  if (!st.users) { st.users = SEED_USERS.map((u) => ({ ...u })); ch = true; }
  if (!st.authSecret) { st.authSecret = crypto.randomBytes(32).toString("hex"); ch = true; }
  return ch;
}

const hashOf = (password, salt) => crypto.scryptSync(String(password), salt, 32).toString("hex");
const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
const checkPassword = (u, password) => same(hashOf(password, u.salt), u.hash);
const setPassword = (u, password) => { u.salt = crypto.randomBytes(16).toString("hex"); u.hash = hashOf(password, u.salt); };
const publicUser = (u) => ({ name: u.username, role: u.role, siteId: u.siteId });

const sign = (state, body) => crypto.createHmac("sha256", state.authSecret).update(body).digest("base64url");
function makeCookie(state, u) {
  const body = Buffer.from(JSON.stringify({ id: u.id, v: u.hash.slice(0, 12), exp: Date.now() + HOURS * 3600000 })).toString("base64url");
  return `${COOKIE}=${body}.${sign(state, body)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${HOURS * 3600}${SECURE}`;
}
const clearCookie = () => `${COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${SECURE}`;
function userFrom(req, cookie = COOKIE) {
  const m = new RegExp(`(?:^|;\\s*)${cookie}=([^;]+)`).exec(req.headers.cookie || "");
  if (!m) return null;
  const [body, sig] = m[1].split(".");
  const state = db.load();
  if (!body || !sig || !same(sig, sign(state, body))) return null;
  let p; try { p = JSON.parse(Buffer.from(body, "base64url").toString()); } catch (e) { return null; }
  if (!(p.exp > Date.now())) return null;
  const u = (state.users || []).find((x) => x.id === p.id);
  return u && u.hash.slice(0, 12) === p.v ? u : null; // a password change ends old sessions
}

// ---- TESTING ONLY: user switching without passwords. Set TEST_SWITCH to false before launch. ----
// Only a browser where the Admin is (or was) logged in can switch: it holds a second signed cookie.
const TEST_SWITCH = process.env.TEST_SWITCH === "1"; // OFF unless you start the server with TEST_SWITCH=1
const TEST_COOKIE = "sb_test";
const testCookie = (state, admin) => makeCookie(state, admin).replace(`${COOKIE}=`, `${TEST_COOKIE}=`);
const clearTestCookie = () => `${TEST_COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${SECURE}`;
function switcher(req) { // the Admin behind this browser, or null
  if (!TEST_SWITCH) return null;
  return [userFrom(req), userFrom(req, TEST_COOKIE)].find((u) => u?.role === "admin") || null;
}

function requireLogin(req, res, next) {
  req.user = userFrom(req);
  if (!req.user) return res.status(401).json({ error: "Please log in" });
  presence.touch(req.user);
  next();
}
const requireRole = (...roles) => (req, res, next) => (roles.includes(req.user?.role) ? next() : res.status(403).json({ error: "Your access level does not allow this" }));
const canSite = (user, siteId) => user.role !== "level1" || user.siteId === siteId;

module.exports = { switcher, testCookie, clearTestCookie, migrateUsers, checkPassword, setPassword, publicUser, makeCookie, clearCookie, userFrom, requireLogin, requireRole, canSite };
