import { Preferences } from "@capacitor/preferences";

import type { BinanceCredentials } from "../binance-api";

// Stored under its own key, which the backup exporter never reads, so the
// API secret stays on this device only.
const KEY = "binance-credentials";

export const binanceCredentialsApi = {
  async get(): Promise<BinanceCredentials | null> {
    const { value } = await Preferences.get({ key: KEY });
    if (!value) return null;
    try {
      const parsed = JSON.parse(value) as BinanceCredentials;
      return parsed.apiKey && parsed.apiSecret ? parsed : null;
    } catch {
      return null;
    }
  },
  async set(credentials: BinanceCredentials) {
    await Preferences.set({ key: KEY, value: JSON.stringify(credentials) });
  },
  async clear() {
    await Preferences.remove({ key: KEY });
  },
};
