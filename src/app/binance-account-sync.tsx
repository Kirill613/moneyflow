import { useEffect } from "react";

import {
  getHoldingsTotalUsd,
  getSyncedInitialBalance,
  useBinanceStore,
} from "@features/binance";
import {
  getAccountBalance,
  useBalanceTransactions,
} from "@features/statistics";

import { useAccountsStore } from "@entities/account";
import { useCurrenciesStore } from "@entities/currency";
import { useCurrencyConversionStore } from "@entities/currency-conversion";

// Keeps every account marked binanceSync equal to the Binance holdings total:
// pulls holdings once on start and re-syncs whenever they are refreshed.
export const BinanceAccountSync = () => {
  const { holdings, usdtPrices, updatedAt, loadCredentials, fetchHoldings } =
    useBinanceStore();
  const { accounts, updateAccount } = useAccountsStore();
  const {
    currencies: { currencies },
  } = useCurrenciesStore();
  const { currencyCodes, rates } = useCurrencyConversionStore();
  const transactions = useBalanceTransactions();

  const hasSyncedAccount = Object.values(accounts).some(
    (account) => account.binanceSync,
  );

  useEffect(() => {
    if (!hasSyncedAccount) return;
    loadCredentials().then(() => {
      if (useBinanceStore.getState().hasCredentials) {
        fetchHoldings();
      }
    });
    // pull once when a synced account appears, not on every change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasSyncedAccount]);

  useEffect(() => {
    if (!holdings || !updatedAt) return;
    const totalUsd = getHoldingsTotalUsd(holdings, usdtPrices);
    for (const account of Object.values(accounts)) {
      if (!account.binanceSync) continue;
      const currency = currencies[account.currencyId];
      if (!currency) continue;
      const initialBalance = getSyncedInitialBalance(
        totalUsd,
        currencyCodes[account.currencyId],
        rates?.bynPerUnit ?? {},
        getAccountBalance(account.id, "0", transactions),
        currency.precision,
      );
      if (
        initialBalance !== null &&
        initialBalance !== account.initialBalance
      ) {
        updateAccount(account.id, {
          title: account.title,
          color: account.color,
          icon: account.icon,
          currencyId: account.currencyId,
          initialBalance,
          binanceSync: true,
        });
      }
    }
    // Re-sync on fresh holdings and also whenever the account's own
    // transactions change: a transfer into the crypto account must not add
    // on top of the Binance total. Writing the same value again is skipped,
    // so the accounts update this triggers settles immediately.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [updatedAt, transactions, accounts, rates]);

  return null;
};
