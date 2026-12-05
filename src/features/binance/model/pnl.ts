import { Decimal } from "decimal.js";

import { BynPerUnit, convertAmount } from "@entities/currency-conversion";

export interface PnlTransfer {
  fromAccount: { accountId: string; amount: string };
  toAccount: { accountId: string; amount: string };
}

export interface CryptoPnl {
  // money put into the crypto account minus money taken out
  investedByn: Decimal;
  investedUsd: Decimal;
  valueByn: Decimal;
  valueUsd: Decimal;
  profitByn: Decimal;
  profitUsd: Decimal;
  // null when nothing net is invested
  profitPercent: number | null;
}

const toByn = (
  amount: string,
  code: string | undefined,
  bynPerUnit: BynPerUnit,
): Decimal =>
  code === "BYN" || code === undefined
    ? new Decimal(amount)
    : convertAmount(amount, code, "BYN", bynPerUnit) ?? new Decimal(0);

/**
 * Profit of the Binance-synced account from transfers into and out of it.
 * The BYN side uses what left the other account (converted at current
 * rates when it wasn't BYN); the USD side uses what landed in the crypto
 * account (USDT, treated as USD).
 */
export function getCryptoPnl(
  cryptoAccountId: string,
  transfers: PnlTransfer[],
  accountCurrencyCode: (accountId: string) => string | undefined,
  bynPerUnit: BynPerUnit,
  valueUsd: Decimal,
): CryptoPnl | null {
  let investedByn = new Decimal(0);
  let investedUsd = new Decimal(0);
  let touched = false;
  for (const transfer of transfers) {
    if (transfer.toAccount.accountId === cryptoAccountId) {
      touched = true;
      investedByn = investedByn.plus(
        toByn(
          transfer.fromAccount.amount,
          accountCurrencyCode(transfer.fromAccount.accountId),
          bynPerUnit,
        ),
      );
      investedUsd = investedUsd.plus(transfer.toAccount.amount);
    } else if (transfer.fromAccount.accountId === cryptoAccountId) {
      touched = true;
      investedByn = investedByn.minus(
        toByn(
          transfer.toAccount.amount,
          accountCurrencyCode(transfer.toAccount.accountId),
          bynPerUnit,
        ),
      );
      investedUsd = investedUsd.minus(transfer.fromAccount.amount);
    }
  }
  if (!touched) {
    return null;
  }
  const bynPerUsd = bynPerUnit.USD ? new Decimal(bynPerUnit.USD) : null;
  const valueByn = bynPerUsd ? valueUsd.mul(bynPerUsd) : new Decimal(0);
  const profitByn = valueByn.minus(investedByn);
  return {
    investedByn,
    investedUsd,
    valueByn,
    valueUsd,
    profitByn,
    profitUsd: valueUsd.minus(investedUsd),
    profitPercent: investedByn.gt(0)
      ? profitByn.div(investedByn).mul(100).toNumber()
      : null,
  };
}
