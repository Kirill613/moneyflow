import { useEffect, useState } from "react";
import { create } from "zustand";

import {
  RatePoint,
  fetchBinanceHistory,
  fetchNbrbHistory,
} from "@shared/api/rate-history-api";

import { isCryptoCurrencyCode } from "./models";

// Crypto trends are quoted in USD (Binance native); fiat ones in BYN (NBRB).
// USDT follows the NBRB dollar since it is treated as 1 USD.
export type HistorySource = "binance" | "nbrb";

export const historySource = (code: string): HistorySource =>
  isCryptoCurrencyCode(code) && code !== "USDT" ? "binance" : "nbrb";

export const historyUnit = (code: string, source = historySource(code)) =>
  source === "binance" ? "$" : "BYN";

const STALE_MS = 15 * 60_000;

interface Entry {
  points: RatePoint[] | null;
  error: string | null;
  loadedAt: number;
}

const useHistoryStore = create<{ entries: Record<string, Entry> }>(() => ({
  entries: {},
}));

async function load(code: string, days: number, source: HistorySource) {
  const key = `${source}:${code}:${days}`;
  const current = useHistoryStore.getState().entries[key];
  if (current && Date.now() - current.loadedAt < STALE_MS) return;
  const set = (entry: Entry) =>
    useHistoryStore.setState((state) => ({
      entries: { ...state.entries, [key]: entry },
    }));
  set({ points: current?.points ?? null, error: null, loadedAt: Date.now() });
  try {
    const points =
      source === "binance"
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

export const useRateHistory = (
  code: string,
  days: number,
  enabled = true,
  source: HistorySource = historySource(code),
) => {
  const entry = useHistoryStore(
    (state) => state.entries[`${source}:${code}:${days}`],
  );
  const [, force] = useState(0);
  useEffect(() => {
    if (enabled) load(code, days, source).then(() => force((n) => n + 1));
  }, [code, days, enabled, source]);
  return entry ?? { points: null, error: null, loadedAt: 0 };
};

export const changePercent = (points: RatePoint[] | null) => {
  if (!points || points.length < 2 || points[0].value === 0) return null;
  return (
    ((points[points.length - 1].value - points[0].value) / points[0].value) *
    100
  );
};
