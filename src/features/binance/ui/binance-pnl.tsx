import { Decimal } from "decimal.js";
import { twMerge } from "tailwind-merge";

import { useAccountsStore } from "@entities/account";
import { useCurrencyConversionStore } from "@entities/currency-conversion";
import { useTransfersStore } from "@entities/transaction";

import { getCryptoPnl } from "../model/pnl";

const money = (value: Decimal, unit: string) =>
  unit === "$" ? `$${value.toFixed(2)}` : `${value.toFixed(2)} ${unit}`;

const signed = (value: Decimal, unit: string) =>
  `${value.gte(0) ? "+" : "−"}${money(value.abs(), unit)}`;

interface BinancePnlProps {
  cryptoAccountId: string;
  valueUsd: Decimal;
}

export const BinancePnl = ({ cryptoAccountId, valueUsd }: BinancePnlProps) => {
  const { transfers } = useTransfersStore((state) => ({
    transfers: state.transfers,
  }));
  const { accounts } = useAccountsStore();
  const { currencyCodes, rates } = useCurrencyConversionStore();

  const pnl = getCryptoPnl(
    cryptoAccountId,
    Object.values(transfers),
    (accountId) => {
      const account = accounts[accountId];
      return account ? currencyCodes[account.currencyId] : undefined;
    },
    rates?.bynPerUnit ?? {},
    valueUsd,
  );

  if (!pnl) {
    return (
      <p className="text-xs text-subtext0">
        Записывай покупки крипты переводом «Карта → {"Крипта"}» — тогда здесь
        появится прибыль/убыток.
      </p>
    );
  }

  const up = pnl.profitByn.gte(0);
  return (
    <div className="rounded bg-surface0 p-4 flex flex-col gap-2">
      <div className="flex justify-between gap-3 text-sm">
        <span className="text-subtext0">Вложено</span>
        <span className="font-bold">{money(pnl.investedByn, "BYN")}</span>
      </div>
      <div className="flex justify-between gap-3 text-sm">
        <span className="text-subtext0">Стоит сейчас</span>
        <span className="font-bold">{money(pnl.valueByn, "BYN")}</span>
      </div>
      <div className="flex justify-between gap-3 border-t border-surface1 pt-2">
        <span className="text-sm text-subtext0">
          {up ? "Прибыль" : "Убыток"}
        </span>
        <span
          className={twMerge("font-extrabold", up ? "text-green" : "text-red")}
        >
          {up ? "▲" : "▼"} {signed(pnl.profitByn, "BYN")}
          {pnl.profitPercent !== null &&
            ` (${pnl.profitPercent >= 0 ? "+" : ""}${pnl.profitPercent.toFixed(
              1,
            )}%)`}
        </span>
      </div>
      <span className="text-[11px] text-subtext0 text-right">
        в долларах: {money(pnl.investedUsd, "$")} → {money(pnl.valueUsd, "$")} (
        {signed(pnl.profitUsd, "$")})
      </span>
    </div>
  );
};
