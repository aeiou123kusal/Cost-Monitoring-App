// Who is using the app right now. Kept in memory only (nothing is stored): every signed-in screen
// calls the server at least every 25 seconds, so a user seen in the last 150 seconds is "live"
// (background browser tabs call less often).
const seen = new Map();
const LIVE_MS = 150000;
const touch = (u) => seen.set(u.id, { name: u.username, role: u.role, siteId: u.siteId, at: Date.now() });
const drop = (id) => seen.delete(id);
const online = () => [...seen.values()].filter((x) => Date.now() - x.at < LIVE_MS).map((x) => ({ name: x.name, role: x.role, siteId: x.siteId, secondsAgo: Math.round((Date.now() - x.at) / 1000) })).sort((a, b) => a.name.localeCompare(b.name));
module.exports = { touch, drop, online };
