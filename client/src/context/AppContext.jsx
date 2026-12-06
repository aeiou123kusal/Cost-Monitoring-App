import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api } from "../api";

const AppContext = createContext(null);

export function AppProvider({ children, user, onLogout }) {
  const isAdmin = user.role === "admin"; // prices / reference data are for the Admin only
  const [reference, setReference] = useState(null);
  const [months, setMonths] = useState([]);
  const [selectedMonthId, setSelectedMonthId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState(null);
  const [error, setError] = useState(null);

  const showToast = useCallback((message, type = "success") => {
    setToast({ message, type });
    window.clearTimeout(showToast._t);
    showToast._t = window.setTimeout(() => setToast(null), 2600);
  }, []);

  // Custom in-app confirmation dialog (replaces the browser's native confirm()).
  // Usage: const ok = await confirmAction({ title, message, confirmLabel, danger }); if (!ok) return;
  const [confirmState, setConfirmState] = useState(null);

  const confirmAction = useCallback((opts) => {
    const options = typeof opts === "string" ? { message: opts } : opts;
    return new Promise((resolve) => {
      setConfirmState({
        title: options.title || "Please confirm",
        message: options.message,
        confirmLabel: options.confirmLabel || "Confirm",
        cancelLabel: options.cancelLabel || "Cancel",
        danger: options.danger !== false,
        resolve,
      });
    });
  }, []);

  const resolveConfirm = useCallback((result) => {
    setConfirmState((prev) => {
      if (prev) prev.resolve(result);
      return null;
    });
  }, []);

  const refreshReference = useCallback(async () => {
    const ref = await api.reference();
    setReference(ref);
    return ref;
  }, []);

  const refreshMonths = useCallback(async (keepSelection = true) => {
    const list = await api.months();
    setMonths(list);
    if (!keepSelection && list.length) {
      setSelectedMonthId(list[list.length - 1].id);
    } else if (keepSelection) {
      setSelectedMonthId((prev) => {
        if (prev && list.some((m) => m.id === prev)) return prev;
        return list.length ? list[list.length - 1].id : null;
      });
    }
    return list;
  }, []);

  useEffect(() => {
    (async () => {
      try {
        if (isAdmin) await Promise.all([refreshReference(), refreshMonths(false)]);
      } catch (e) {
        setError(e.message);
      } finally {
        setLoading(false);
      }
    })();
  }, [refreshReference, refreshMonths]);

  const selectedMonth = useMemo(
    () => months.find((m) => m.id === selectedMonthId) || null,
    [months, selectedMonthId]
  );

  // The price list in force = the most recent month. Pages other than Material Prices
  // no longer offer a month picker; they simply use this one.
  const activeMonth = useMemo(
    () => [...months].sort((a, b) => (b.year - a.year) || (b.month - a.month))[0] || null,
    [months]
  );

  const createMonth = useCallback(async (year, month) => {
    const created = await api.createMonth(year, month);
    await refreshMonths(false);
    setSelectedMonthId(created.id);
    showToast(`${created.label} created`);
    return created;
  }, [refreshMonths, showToast]);

  const deleteMonth = useCallback(async (id) => {
    await api.deleteMonth(id);
    await refreshMonths(false);
    showToast("Month deleted", "success");
  }, [refreshMonths, showToast]);

  const value = {
    user,
    onLogout,
    reference,
    refreshReference,
    months,
    selectedMonth,
    selectedMonthId,
    activeMonth,
    activeMonthId: activeMonth ? activeMonth.id : null,
    setSelectedMonthId,
    createMonth,
    deleteMonth,
    loading,
    error,
    toast,
    showToast,
    confirmState,
    confirmAction,
    resolveConfirm,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used within AppProvider");
  return ctx;
}
