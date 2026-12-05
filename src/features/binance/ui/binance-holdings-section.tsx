import { Decimal } from "decimal.js";
import { DateTime } from "luxon";
import { useEffect } from "react";

import { useAccountsStore } from "@entities/account";
import { useCurrencyConversionStore } from "@entities/currency-conversion";

import { Button } from "@shared/ui/buttons";
import { Link } from "@shared/ui/links";

import { useBinanceStore } from "../model/store";

// Holdings worth less than this (in USD) are folded into one "dust" line.
const DUST_USD = 1;

const formatAmount = (value: Decimal) =>
  value.gte(1)
    ? value.toFixed(4).replace(/\.?0+$/, "")
    : value.toSignificantDigits(4).toString();

export const BinanceHoldingsSection = () => {
  const {
    hasCredentials,
    holdings,
    usdtPrices,
    updatedAt,
    isLoading,
    error,
    loadCredentials,
    fetchHoldings,
  } = useBinanceStore();
  const { rates, currencyCodes } = useCurrencyConversionStore();
  const { accounts, createAccount } = useAccountsStore();
  const syncedAccount = Object.values(accounts).find(
    (account) => account.binanceSync,
  );
  const usdCurrencyId = Object.entries(currencyCodes).find(
    ([, code]) => code === "USD",
  )?.[0];
  const onCreateAccount = async () => {
    if (!usdCurrencyId) return;
    await createAccount({
      title: "Крипта",
      color: "yellow",
      icon: "bitcoin",
      currencyId: usdCurrencyId,
      initialBalance: "0",
      binanceSync: true,
    });
    await fetchHoldings();
  };
  const bynPerUsd = rates?.bynPerUnit.USD
    ? new Decimal(rates.bynPerUnit.USD)
    : null;

  useEffect(() => {
    loadCredentials().then(() => {
      if (useBinanceStore.getState().hasCredentials && !holdings) {
        fetchHoldings();
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!hasCredentials) {
    return (
      <div className="rounded bg-surface0 p-4 flex flex-col gap-2">
        <span className="font-bold">Мой Binance</span>
        <span className="text-xs text-subtext0">
          Подключи ключ только на чтение — здесь появятся твои балансы.
        </span>
        <Link to="/binance" className="text-sm text-lavender font-bold">
          Подключить →
        </Link>
      </div>
    );
  }

  const rows = (holdings ?? [])
    .map(({ asset, amount }) => {
      const price = usdtPrices[asset];
      const usd = price ? new Decimal(amount).mul(price) : null;
      return { asset, amount: new Decimal(amount), usd };
    })
    .sort((a, b) => (b.usd?.toNumber() ?? -1) - (a.usd?.toNumber() ?? -1));
  const visible = rows.filter(
    (row) => row.usd === null || row.usd.gte(DUST_USD),
  );
  const dust = rows.filter((row) => row.usd !== null && row.usd.lt(DUST_USD));
  const totalUsd = rows.reduce(
    (sum, row) => (row.usd ? sum.plus(row.usd) : sum),
    new Decimal(0),
  );
  const dustUsd = dust.reduce(
    (sum, row) => sum.plus(row.usd ?? 0),
    new Decimal(0),
  );
  const looksBlocked =
    error !== null &&
    /fetch|network|timeout/i.test(error) &&
    !error.includes("недоступен");

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <div className="flex flex-col">
          <span className="text-h2 text-text">Мой Binance</span>
          <span className="text-xs text-subtext0">
            {updatedAt
              ? `Spot + Funding · ${DateTime.fromISO(updatedAt).toFormat(
                  "dd.MM HH:mm",
                )}`
              : "Spot + Funding"}
          </span>
        </div>
        <Button
          size="sm"
          variant="outlined"
          onClick={() => fetchHoldings()}
          disabled={isLoading}
        >
          {isLoading ? "Загружаю…" : "Обновить"}
        </Button>
      </div>
      {error && (
        <p className="text-xs text-red">
          Binance: {error}
          {looksBlocked &&
            " — похоже, api.binance.com недоступен из этой сети (VPN?)"}
        </p>
      )}
      {holdings &&
        (syncedAccount ? (
          <p className="text-xs text-subtext0">
            Сумма подтягивается в счёт «{syncedAccount.title}» на балансах.
          </p>
        ) : usdCurrencyId ? (
          <Button size="sm" onClick={onCreateAccount}>
            Добавить счёт «Крипта» в балансы
          </Button>
        ) : (
          <p className="text-xs text-subtext0">
            Чтобы добавить счёт в балансы, назначь валюте с долларами код USD в
            настройках.
          </p>
        ))}
      {holdings && (
        <>
          <div className="rounded bg-surface0 p-4 flex justify-between gap-3">
            <span className="text-sm text-subtext0">Итого</span>
            <div className="flex flex-col items-end">
              <span className="font-bold">
                {bynPerUsd
                  ? `${totalUsd.mul(bynPerUsd).toFixed(2)} BYN`
                  : `$${totalUsd.toFixed(2)}`}
              </span>
              {bynPerUsd && (
                <span className="text-xs text-subtext0">
                  ≈ ${totalUsd.toFixed(2)}
                </span>
              )}
            </div>
          </div>
          {visible.length === 0 && (
            <p className="text-sm text-subtext0">Балансов нет.</p>
          )}
          {visible.map((row) => (
            <div
              key={row.asset}
              className="flex items-center justify-between gap-3 rounded bg-surface0 p-4"
            >
              <div className="flex flex-col">
                <span className="font-bold">{row.asset}</span>
                <span className="text-xs text-subtext0">
                  {formatAmount(row.amount)}
                </span>
              </div>
              <div className="flex flex-col items-end">
                <span className="font-bold">
                  {row.usd === null
                    ? "нет цены"
                    : bynPerUsd
                    ? `${row.usd.mul(bynPerUsd).toFixed(2)} BYN`
                    : `$${row.usd.toFixed(2)}`}
                </span>
                {row.usd !== null && bynPerUsd && (
                  <span className="text-xs text-subtext0">
                    ≈ ${row.usd.toFixed(2)}
                  </span>
                )}
              </div>
            </div>
          ))}
          {dust.length > 0 && (
            <p className="text-xs text-subtext0">
              Мелочь: {dust.length} монет на ≈ ${dustUsd.toFixed(2)}
            </p>
          )}
        </>
      )}
    </div>
  );
};
