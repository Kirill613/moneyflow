import { Decimal } from "decimal.js";
import { ReactNode } from "react";
import { twMerge } from "tailwind-merge";

import { useAccountsStore } from "@entities/account";
import { useCurrencyConversionStore } from "@entities/currency-conversion";
import { useTransfersStore } from "@entities/transaction";

import { getCryptoPnl } from "../model/pnl";

const usd = (value: Decimal, sign = false) =>
  `${sign ? (value.gte(0) ? "+" : "−") : ""}$${value.abs().toFixed(2)}`;
const byn = (value: Decimal, sign = false) =>
  `${sign ? (value.gte(0) ? "+" : "−") : ""}${value.abs().toFixed(2)} BYN`;

// One compact column: small label, BYN value, "≈ $" beneath.
const Cell = ({
  label,
  main,
  secondary,
  align = "start",
  className,
}: {
  label: ReactNode;
  main: string;
  secondary: string | null;
  align?: "start" | "end";
  className?: string;
}) => (
  <div
    className={twMerge(
      "flex flex-col min-w-0",
      align === "end" ? "items-end text-right" : "items-start",
    )}
  >
    <span className="text-[11px] text-subtext0">{label}</span>
    <span className={twMerge("text-sm font-bold whitespace-nowrap", className)}>
      {main}
    </span>
    {secondary && (
      <span className="text-[11px] text-subtext0 whitespace-nowrap">
        ≈ {secondary}
      </span>
    )}
  </div>
);

interface BinancePnlProps {
  cryptoAccountId: string | undefined;
  valueUsd: Decimal;
}

export const BinancePnl = ({ cryptoAccountId, valueUsd }: BinancePnlProps) => {
  const { transfers } = useTransfersStore((state) => ({
    transfers: state.transfers,
  }));
  const { accounts } = useAccountsStore();
  const { currencyCodes, rates } = useCurrencyConversionStore();
  const bynPerUsd = rates?.bynPerUnit.USD
    ? new Decimal(rates.bynPerUnit.USD)
    : null;

  const pnl = cryptoAccountId
    ? getCryptoPnl(
        cryptoAccountId,
        Object.values(transfers),
        (accountId) => {
          const account = accounts[accountId];
          return account ? currencyCodes[account.currencyId] : undefined;
        },
        rates?.bynPerUnit ?? {},
        valueUsd,
      )
    : null;

  const value = (
    <Cell
      label="Сейчас"
      main={bynPerUsd ? byn(valueUsd.mul(bynPerUsd)) : usd(valueUsd)}
      secondary={bynPerUsd ? usd(valueUsd) : null}
      align={pnl ? "start" : "end"}
    />
  );

  if (!pnl) {
    return (
      <div className="rounded bg-surface0 px-4 py-3 flex items-center justify-between gap-3">
        <span className="text-xs text-subtext0 min-w-0 flex-1 pr-2">
          {cryptoAccountId
            ? "Покупки записывай переводом на «Крипту» — появится прибыль"
            : "Стоимость монет"}
        </span>
        {value}
      </div>
    );
  }

  const up = pnl.profitByn.gte(0);
  return (
    <div className="rounded bg-surface0 px-4 py-3 grid grid-cols-3 gap-2">
      <Cell
        label="Вложено"
        main={byn(pnl.investedByn)}
        secondary={usd(pnl.investedUsd)}
      />
      {value}
      <Cell
        align="end"
        className={up ? "text-green" : "text-red"}
        label={
          <>
            {up ? "Прибыль" : "Убыток"}
            {pnl.profitPercent !== null && (
              <span className={up ? "text-green" : "text-red"}>
                {" "}
                {up ? "▲" : "▼"} {Math.abs(pnl.profitPercent).toFixed(1)}%
              </span>
            )}
          </>
        }
        main={byn(pnl.profitByn, true)}
        secondary={usd(pnl.profitUsd, true)}
      />
    </div>
  );
};
