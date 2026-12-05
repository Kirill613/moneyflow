import { Decimal } from "decimal.js";
import { DateTime } from "luxon";
import { useEffect } from "react";

import { Header } from "@widgets/header";

import { BinanceHoldingsSection } from "@features/binance";

import { useCurrenciesStore } from "@entities/currency";
import {
  isCryptoCurrencyCode,
  useCurrencyConversionStore,
} from "@entities/currency-conversion";

import { Button } from "@shared/ui/buttons";
import { PageLayout } from "@shared/ui/layouts";
import { Link } from "@shared/ui/links";

// Crypto quotes move constantly; refresh them when older than this.
const CRYPTO_STALE_MINUTES = 10;

const formatRate = (value: Decimal) => {
  if (value.gte(1000)) return value.toFixed(0);
  if (value.gte(1)) return value.toFixed(4).replace(/\.?0+$/, "");
  return value.toSignificantDigits(4).toString();
};

export const RatesPage = () => {
  const {
    currencies: { order, currencies },
  } = useCurrenciesStore();
  const {
    currencyCodes,
    rates,
    isRefreshingRates,
    refreshError,
    refreshRates,
  } = useCurrencyConversionStore();

  const bynPerUnit = rates?.bynPerUnit ?? {};
  const assigned = order
    .map((currencyId) => ({
      currency: currencies[currencyId],
      code: currencyCodes[currencyId],
    }))
    .filter(({ currency }) => currency !== undefined);
  const hasCrypto = assigned.some(
    ({ code }) => code && isCryptoCurrencyCode(code),
  );

  useEffect(() => {
    const today = DateTime.now().toFormat("yyyy-MM-dd");
    const cryptoAge = rates?.cryptoUpdatedAt
      ? DateTime.now().diff(DateTime.fromISO(rates.cryptoUpdatedAt), "minutes")
          .minutes
      : Infinity;
    if (
      !isRefreshingRates &&
      (rates?.date !== today || (hasCrypto && cryptoAge > CRYPTO_STALE_MINUTES))
    ) {
      refreshRates();
    }
    // refresh once per visit, not on every store change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const usdRate = bynPerUnit.USD ? new Decimal(bynPerUnit.USD) : null;

  return (
    <PageLayout className="pb-32 text-text">
      <Header title="Курсы" />
      <div className="flex items-center justify-between gap-3">
        <div className="flex flex-col text-xs text-subtext0">
          <span>
            НБРБ:{" "}
            {rates ? DateTime.fromISO(rates.date).toFormat("dd.MM.yyyy") : "—"}
          </span>
          {hasCrypto && (
            <span>
              Binance:{" "}
              {rates?.cryptoUpdatedAt
                ? DateTime.fromISO(rates.cryptoUpdatedAt).toFormat(
                    "dd.MM HH:mm",
                  )
                : "—"}
            </span>
          )}
        </div>
        <Button
          size="sm"
          variant="outlined"
          onClick={() => refreshRates()}
          disabled={isRefreshingRates}
        >
          {isRefreshingRates ? "Обновляю…" : "Обновить"}
        </Button>
      </div>
      {refreshError && (
        <p className="text-xs text-red">Не удалось обновить: {refreshError}</p>
      )}
      <div className="flex flex-col gap-3">
        {assigned.map(({ currency, code }) => {
          if (!code) {
            return (
              <div key={currency.id} className="rounded bg-surface0 p-4">
                <div className="flex justify-between gap-3">
                  <span className="font-bold">{currency.symbol}</span>
                  <span className="text-sm text-subtext0">нет кода</span>
                </div>
                <Link
                  to="/currency-codes"
                  className="text-xs text-lavender mt-1 block"
                >
                  Назначить код в настройках →
                </Link>
              </div>
            );
          }
          if (code === "BYN") {
            return null;
          }
          const rate = bynPerUnit[code] ? new Decimal(bynPerUnit[code]) : null;
          const crypto = isCryptoCurrencyCode(code);
          return (
            <div
              key={currency.id}
              className="flex items-center justify-between gap-3 rounded bg-surface0 p-4"
            >
              <div className="flex flex-col">
                <span className="font-bold">{code}</span>
                <span className="text-xs text-subtext0">
                  {currency.symbol.trim() !== code
                    ? `${currency.symbol} · `
                    : ""}
                  {crypto ? "Binance" : "НБРБ"}
                </span>
              </div>
              <div className="flex flex-col items-end">
                <span className="font-bold">
                  {rate ? `${formatRate(rate)} BYN` : "нет курса"}
                </span>
                {rate && usdRate && code !== "USD" && (
                  <span className="text-xs text-subtext0">
                    ≈ ${formatRate(rate.div(usdRate))}
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
      <p className="text-xs text-subtext0">
        Курс за 1 единицу валюты. Криптовалюты считаются через USDT ≈ USD по
        курсу НБРБ.
      </p>
      <BinanceHoldingsSection />
    </PageLayout>
  );
};
