import { Decimal } from "decimal.js";

import { BynPerUnit, convertAmount } from "@entities/currency-conversion";

import { BinanceAssetBalance } from "@shared/api/binance-api";

export const getHoldingsTotalUsd = (
  holdings: BinanceAssetBalance[],
  usdtPrices: Record<string, string>,
): Decimal =>
  holdings.reduce((sum, { asset, amount }) => {
    const price = usdtPrices[asset];
    return price ? sum.plus(new Decimal(amount).mul(price)) : sum;
  }, new Decimal(0));

/**
 * The initialBalance that makes a synced account show exactly the Binance
 * total: target (converted into the account currency and rounded to its
 * precision) minus what the account's own transactions already contribute.
 * Returns null when the account currency can't be converted from USD.
 */
export function getSyncedInitialBalance(
  totalUsd: Decimal,
  accountCurrencyCode: string | undefined,
  bynPerUnit: BynPerUnit,
  transactionsNet: string,
  precision: number,
): string | null {
  if (!accountCurrencyCode) {
    return null;
  }
  // USDT is treated as 1 USD everywhere, so these need no exchange rate
  const target =
    accountCurrencyCode === "USD" || accountCurrencyCode === "USDT"
      ? totalUsd
      : convertAmount(
          totalUsd.toString(),
          "USD",
          accountCurrencyCode,
          bynPerUnit,
        );
  if (target === null) {
    return null;
  }
  return target
    .toDecimalPlaces(precision)
    .minus(transactionsNet)
    .toFixed(precision);
}
