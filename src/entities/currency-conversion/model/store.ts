import { DateTime } from "luxon";
import { create } from "zustand";
import { devtools } from "zustand/middleware";

import { fetchBinancePrices } from "@shared/api/binance-api";
import {
  CachedRatesDTO,
  currencyConversionApi,
} from "@shared/api/currency-conversion-api";
import { fetchDailyRates } from "@shared/api/nbrb-api";

import { buildBynPerUnit, buildCryptoBynPerUnit } from "../lib/convert";
import { CRYPTO_CURRENCY_CODES } from "../model/models";

interface CurrencyConversionStoreState {
  currencyCodes: Record<string, string>;
  targetCode: string;
  rates: CachedRatesDTO | null;
  isRefreshingRates: boolean;
  refreshError: string | null;
  fetchCurrencyConversion(): Promise<void>;
  setCurrencyCode(currencyId: string, code: string): Promise<void>;
  setTargetCode(code: string): Promise<void>;
  refreshRates(): Promise<void>;
}

export const useCurrencyConversionStore =
  create<CurrencyConversionStoreState>()(
    devtools((set, get) => ({
      currencyCodes: {},
      targetCode: "BYN",
      rates: null,
      isRefreshingRates: false,
      refreshError: null,
      async fetchCurrencyConversion() {
        const { currencyCodes, targetCode, rates } =
          await currencyConversionApi.getCurrencyConversion();
        set({ currencyCodes, targetCode, rates });
      },
      async setCurrencyCode(currencyId, code) {
        const currencyCodes = { ...get().currencyCodes };
        if (code) {
          currencyCodes[currencyId] = code;
        } else {
          delete currencyCodes[currencyId];
        }
        await currencyConversionApi.setCurrencyConversion({
          currencyCodes,
          targetCode: get().targetCode,
          rates: get().rates,
        });
        set({ currencyCodes });
      },
      async setTargetCode(code) {
        await currencyConversionApi.setCurrencyConversion({
          currencyCodes: get().currencyCodes,
          targetCode: code,
          rates: get().rates,
        });
        set({ targetCode: code });
      },
      async refreshRates() {
        set({ isRefreshingRates: true, refreshError: null });
        const previous = get().rates;
        const errors: string[] = [];

        // NBRB and Binance are independent: a failure of one keeps the other
        // fresh and leaves the previously cached values of the failed source.
        let fiat: Record<string, string> | null = null;
        let date = previous?.date ?? DateTime.now().toFormat("yyyy-MM-dd");
        try {
          fiat = buildBynPerUnit(await fetchDailyRates());
          date = DateTime.now().toFormat("yyyy-MM-dd");
        } catch (error) {
          errors.push(
            `NBRB: ${error instanceof Error ? error.message : "failed"}`,
          );
        }

        const bynPerUnit: Record<string, string> = {
          ...(previous?.bynPerUnit ?? {}),
          ...(fiat ?? {}),
        };

        let cryptoUpdatedAt = previous?.cryptoUpdatedAt;
        try {
          const pairs = CRYPTO_CURRENCY_CODES.filter(
            (code) => code !== "USDT",
          ).map((code) => `${code}USDT`);
          const prices = await fetchBinancePrices(pairs);
          const usdtPrices = Object.fromEntries(
            prices.map(({ symbol, price }) => [
              symbol.replace(/USDT$/, ""),
              price,
            ]),
          );
          Object.assign(
            bynPerUnit,
            buildCryptoBynPerUnit(usdtPrices, bynPerUnit.USD),
          );
          cryptoUpdatedAt = DateTime.now().toISO() ?? undefined;
        } catch (error) {
          errors.push(
            `Binance: ${error instanceof Error ? error.message : "failed"}`,
          );
        }

        const updated =
          fiat !== null || cryptoUpdatedAt !== previous?.cryptoUpdatedAt;
        if (updated) {
          const rates: CachedRatesDTO = { date, bynPerUnit, cryptoUpdatedAt };
          await currencyConversionApi.setCurrencyConversion({
            currencyCodes: get().currencyCodes,
            targetCode: get().targetCode,
            rates,
          });
          set({ rates });
        }
        set({
          isRefreshingRates: false,
          refreshError: errors.length ? errors.join("; ") : null,
        });
      },
    })),
  );
