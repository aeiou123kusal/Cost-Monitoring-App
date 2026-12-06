import { useEffect, useRef } from "react";
import { useApp } from "../context/AppContext";

export default function ConfirmDialog() {
  const { confirmState, resolveConfirm } = useApp();
  const confirmBtnRef = useRef(null);

  useEffect(() => {
    if (!confirmState) return;
    confirmBtnRef.current?.focus();
    function onKey(e) {
      if (e.key === "Escape") resolveConfirm(false);
      if (e.key === "Enter") resolveConfirm(true);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [confirmState, resolveConfirm]);

  if (!confirmState) return null;

  return (
    <div className="modal-overlay" onMouseDown={() => resolveConfirm(false)}>
      <div className="modal-dialog" role="alertdialog" aria-modal="true" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-title">{confirmState.title}</div>
        <div className="modal-message">{confirmState.message}</div>
        <div className="modal-actions">
          <button className="btn" onClick={() => resolveConfirm(false)}>
            {confirmState.cancelLabel}
          </button>
          <button
            ref={confirmBtnRef}
            className={`btn ${confirmState.danger ? "btn-danger btn-danger-solid" : "btn-primary"}`}
            onClick={() => resolveConfirm(true)}
          >
            {confirmState.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
