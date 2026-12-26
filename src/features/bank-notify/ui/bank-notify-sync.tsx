import { App as AppPlugin } from "@capacitor/app";
import { useEffect } from "react";

import {
  useExpenseCategoriesStore,
  useIncomeCategoriesStore,
} from "@entities/category";

import {
  bankNotifyApi,
  isBankNotifySupported,
} from "@shared/api/bank-notify-api";

import { useBankNotifyStore } from "../model/store";

// Adds the operations parsed in the background: on start, when the app comes
// back to the foreground and right away when a new one arrives while open.
// Also keeps the category list the native side sends to the model current.
export const BankNotifySync = () => {
  const {
    loaded,
    enabled,
    hasHeld,
    load,
    syncCategories,
    applyResults,
    refresh,
  } = useBankNotifyStore((state) => ({
    loaded: state.loaded,
    enabled: state.config.enabled,
    hasHeld: state.hasHeld,
    load: state.load,
    syncCategories: state.syncCategories,
    applyResults: state.applyResults,
    refresh: state.refresh,
  }));
  const expenseCategories = useExpenseCategoriesStore(
    (state) => state.expenseCategories,
  );
  const incomeCategories = useIncomeCategoriesStore(
    (state) => state.incomeCategories,
  );

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!loaded || !enabled) return;
    syncCategories();
  }, [loaded, enabled, expenseCategories, incomeCategories, syncCategories]);

  useEffect(() => {
    if (!loaded || !enabled || !isBankNotifySupported()) return;

    const run = async () => {
      await applyResults();
      // Retries anything left pending (no network or VPN at that moment).
      await bankNotifyApi.processNow();
      await refresh();
    };
    run();

    const resume = AppPlugin.addListener("appStateChange", ({ isActive }) => {
      if (isActive) run();
    });
    const results = bankNotifyApi.onResults(async () => {
      await applyResults();
      await refresh();
    });
    return () => {
      resume.then((handle) => handle.remove());
      results.then((handle) => handle.remove());
    };
  }, [loaded, enabled, applyResults, refresh]);

  // A one-sided transfer waits for its pair; decide on it once that time is up.
  useEffect(() => {
    if (!hasHeld) return;
    const timer = setInterval(() => applyResults(), 60_000);
    return () => clearInterval(timer);
  }, [hasHeld, applyResults]);

  return null;
};
