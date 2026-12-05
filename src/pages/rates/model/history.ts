import { useEffect, useState } from "react";
import { create } from "zustand";

import { isCryptoCurrencyCode } from "@entities/currency-conversion";

import {
  RatePoint,
  fetchBinanceHistory,
  fetchNbrbHistory,
} from "@shared/api/rate-history-api";

// Crypto trends are quoted in USD (Binance native); fiat ones in BYN (NBRB).
// USDT follows the NBRB dollar since it is treated as 1 USD.
export const historyUnit = (code: string) =>
  isCryptoCurrencyCode(code) && code !== "USDT" ? "$" : "BYN";

const STALE_MS = 15 * 60_000;

interface Entry {
  points: RatePoint[] | null;
  error: string | null;
  loadedAt: number;
}

const useHistoryStore = create<{ entries: Record<string, Entry> }>(() => ({
  entries: {},
}));

async function load(code: string, days: number) {
  const key = `${code}:${days}`;
  const current = useHistoryStore.getState().entries[key];
  if (current && Date.now() - current.loadedAt < STALE_MS) return;
  const set = (entry: Entry) =>
    useHistoryStore.setState((state) => ({
      entries: { ...state.entries, [key]: entry },
    }));
  set({ points: current?.points ?? null, error: null, loadedAt: Date.now() });
  try {
    const points =
      historyUnit(code) === "$"
        ? await fetchBinanceHistory(code, days)
        : await fetchNbrbHistory(code === "USDT" ? "USD" : code, days);
    set({ points, error: null, loadedAt: Date.now() });
  } catch (error) {
    set({
      points: null,
      error: error instanceof Error ? error.message : "failed",
      loadedAt: 0,
    });
  }
}

export const useRateHistory = (code: string, days: number, enabled = true) => {
  const entry = useHistoryStore((state) => state.entries[`${code}:${days}`]);
  const [, force] = useState(0);
  useEffect(() => {
    if (enabled) load(code, days).then(() => force((n) => n + 1));
  }, [code, days, enabled]);
  return entry ?? { points: null, error: null, loadedAt: 0 };
};

export const changePercent = (points: RatePoint[] | null) => {
  if (!points || points.length < 2 || points[0].value === 0) return null;
  return (
    ((points[points.length - 1].value - points[0].value) / points[0].value) *
    100
  );
};
