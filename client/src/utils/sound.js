// Small sound effects made by the browser itself (no sound files).
const KEY = "sb-sound";
export const soundOn = () => { try { return localStorage.getItem(KEY) !== "off"; } catch (e) { return true; } };
export const setSoundOn = (v) => { try { localStorage.setItem(KEY, v ? "on" : "off"); } catch (e) { /* not stored */ } };
let ctx = null;
function tone(freq, start, length, type = "sine", volume = 0.18, slideTo = null) {
  const t = ctx.currentTime + start, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + length);
  g.gain.setValueAtTime(volume, t); g.gain.exponentialRampToValueAtTime(0.001, t + length);
  o.connect(g); g.connect(ctx.destination); o.start(t); o.stop(t + length);
}
export function play(kind) {
  if (!soundOn()) return;
  try {
    ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === "suspended") ctx.resume();
    if (kind === "place") { tone(190, 0, 0.13, "triangle", 0.3, 70); tone(900, 0, 0.04, "square", 0.04); } // a pole set down in its slot
    else if (kind === "fill") for (let i = 0; i < 5; i++) tone(190 - i * 6, i * 0.07, 0.11, "triangle", 0.25, 70);
    else if (kind === "remove") tone(320, 0, 0.12, "sine", 0.14, 160);
    else if (kind === "saved") [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.09, 0.28, "sine", 0.14));
  } catch (e) { /* no sound on this device */ }
}
