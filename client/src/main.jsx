import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./styles/fonts.css";
import "./styles/global.css";
import "./styles/themes.css";

// Number fields must only change when typed into: the mouse wheel (and the up/down
// arrow keys) must never nudge an entered value.
document.addEventListener("wheel", () => {
  const el = document.activeElement;
  if (el && el.tagName === "INPUT" && el.type === "number") el.blur();
}, { passive: true });
document.addEventListener("keydown", (e) => {
  const el = document.activeElement;
  if ((e.key === "ArrowUp" || e.key === "ArrowDown") && el && el.tagName === "INPUT" && el.type === "number") e.preventDefault();
});

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) navigator.serviceWorker.register("/sw.js").catch(() => {});
