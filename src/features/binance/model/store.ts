import { DateTime } from "luxon";
import { create } from "zustand";

import {
  BinanceAssetBalance,
  BinanceCredentials,
  fetchAllUsdtPrices,
  fetchBinanceHoldings,
} from "@shared/api/binance-api";
import { binanceCredentialsApi } from "@shared/api/binance-credentials-api";

interface BinanceStoreState {
  hasCredentials: boolean;
  holdings: BinanceAssetBalance[] | null;
  usdtPrices: Record<string, string>;
  updatedAt: string | null;
  isLoading: boolean;
  error: string | null;
  loadCredentials(): Promise<void>;
  saveCredentials(credentials: BinanceCredentials): Promise<void>;
  clearCredentials(): Promise<void>;
  fetchHoldings(): Promise<void>;
}

export const useBinanceStore = create<BinanceStoreState>()((set) => ({
  hasCredentials: false,
  holdings: null,
  usdtPrices: {},
  updatedAt: null,
  isLoading: false,
  error: null,
  async loadCredentials() {
    set({ hasCredentials: (await binanceCredentialsApi.get()) !== null });
  },
  async saveCredentials(credentials) {
    await binanceCredentialsApi.set({
      apiKey: credentials.apiKey.trim(),
      apiSecret: credentials.apiSecret.trim(),
    });
    set({ hasCredentials: true, holdings: null, error: null });
  },
  async clearCredentials() {
    await binanceCredentialsApi.clear();
    set({
      hasCredentials: false,
      holdings: null,
      error: null,
      updatedAt: null,
    });
  },
  async fetchHoldings() {
    const credentials = await binanceCredentialsApi.get();
    if (!credentials) {
      set({ hasCredentials: false });
      return;
    }
    set({ isLoading: true, error: null });
    try {
      const [holdings, usdtPrices] = await Promise.all([
        fetchBinanceHoldings(credentials),
        fetchAllUsdtPrices(),
      ]);
      set({
        holdings,
        usdtPrices,
        updatedAt: DateTime.now().toISO(),
        isLoading: false,
      });
    } catch (error) {
      set({
        isLoading: false,
        error:
          error instanceof Error ? error.message : "Binance request failed",
      });
    }
  },
}));
