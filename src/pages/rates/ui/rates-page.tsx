import { Decimal } from "decimal.js";
import { DateTime } from "luxon";
import { ReactNode, useEffect } from "react";

import { Header } from "@widgets/header";

import { BinanceHoldingsSection, useBinanceStore } from "@features/binance";

import { useCurrenciesStore } from "@entities/currency";
import {
  isCryptoCurrencyCode,
  useCurrencyConversionStore,
} from "@entities/currency-conversion";

import { Button } from "@shared/ui/buttons";
import { PageLayout } from "@shared/ui/layouts";
import { Link } from "@shared/ui/links";

import { RateCard } from "./rate-card";

// Crypto quotes move constantly; refresh them when older than this.
const CRYPTO_STALE_MINUTES = 10;
// Always shown in the Binance section, plus any crypto the user holds.
const DEFAULT_CRYPTO = ["BTC", "ETH"];

const SourceRow = ({
  label,
  date,
  button,
}: {
  label: string;
  date: string;
  button: ReactNode;
}) => (
  <div className="flex items-center justify-between gap-3">
    <span className="text-xs text-subtext0">
      {label}: {date}
    </span>
    {button}
  </div>
);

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
  const {
    hasCredentials,
    updatedAt: holdingsUpdatedAt,
    isLoading: isLoadingHoldings,
    fetchHoldings,
  } = useBinanceStore();

  const bynPerUnit = rates?.bynPerUnit ?? {};
  const usdRate = bynPerUnit.USD ? new Decimal(bynPerUnit.USD) : null;
  const assigned = order
    .map((currencyId) => ({
      currency: currencies[currencyId],
      code: currencyCodes[currencyId],
    }))
    .filter(({ currency }) => currency !== undefined);
  const fiat = assigned.filter(
    ({ code }) => !code || (code !== "BYN" && !isCryptoCurrencyCode(code)),
  );
  // USDT is pegged to the dollar, so it gets no card of its own
  const crypto = [
    ...DEFAULT_CRYPTO,
    ...assigned
      .map(({ code }) => code)
      .filter(
        (code): code is string =>
          !!code &&
          isCryptoCurrencyCode(code) &&
          code !== "USDT" &&
          !DEFAULT_CRYPTO.includes(code),
      ),
  ].filter((code, index, all) => all.indexOf(code) === index);

  useEffect(() => {
    const today = DateTime.now().toFormat("yyyy-MM-dd");
    const cryptoAge = rates?.cryptoUpdatedAt
      ? DateTime.now().diff(DateTime.fromISO(rates.cryptoUpdatedAt), "minutes")
          .minutes
      : Infinity;
    if (
      !isRefreshingRates &&
      (rates?.date !== today || cryptoAge > CRYPTO_STALE_MINUTES)
    ) {
      refreshRates();
    }
    // refresh once per visit, not on every store change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const binanceTime = holdingsUpdatedAt ?? rates?.cryptoUpdatedAt;
  const refreshBinance = () =>
    Promise.all([
      refreshRates(),
      hasCredentials ? fetchHoldings() : Promise.resolve(),
    ]);
  const binanceBusy = isRefreshingRates || isLoadingHoldings;

  return (
    <PageLayout className="pb-32 text-text">
      <Header title="Курсы" />

      <SourceRow
        label="НБРБ"
        date={rates ? DateTime.fromISO(rates.date).toFormat("dd.MM.yyyy") : "—"}
        button={
          <Button
            size="xs"
            variant="outlined"
            onClick={() => refreshRates()}
            disabled={isRefreshingRates}
          >
            {isRefreshingRates ? "Обновляю…" : "Обновить"}
          </Button>
        }
      />
      {refreshError && (
        <p className="text-xs text-red">Не удалось обновить: {refreshError}</p>
      )}
      <div className="flex flex-col gap-3">
        {fiat.map(({ currency, code }) =>
          !code ? (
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
          ) : (
            <RateCard
              key={currency.id}
              code={code}
              symbol={currency.symbol}
              source="НБРБ"
              rate={bynPerUnit[code] ? new Decimal(bynPerUnit[code]) : null}
              usdRate={usdRate}
            />
          ),
        )}
      </div>

      <div className="mt-1">
        <SourceRow
          label="Binance"
          date={
            binanceTime
              ? DateTime.fromISO(binanceTime).toFormat("dd.MM HH:mm")
              : "—"
          }
          button={
            <Button
              size="xs"
              variant="outlined"
              onClick={refreshBinance}
              disabled={binanceBusy}
            >
              {binanceBusy ? "Обновляю…" : "Обновить"}
            </Button>
          }
        />
      </div>
      <div className="flex flex-col gap-3">
        {crypto.map((code) => (
          <RateCard
            key={code}
            code={code}
            symbol={code}
            source="Binance"
            rate={bynPerUnit[code] ? new Decimal(bynPerUnit[code]) : null}
            usdRate={usdRate}
            usdBelow
          />
        ))}
      </div>
      <BinanceHoldingsSection />
    </PageLayout>
  );
};
