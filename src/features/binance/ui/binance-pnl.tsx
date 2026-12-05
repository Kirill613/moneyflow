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

// Same layout as other money rows in the app: BYN on top, "≈ $" beneath.
const Row = ({
  label,
  main,
  secondary,
  className,
}: {
  label: string;
  main: ReactNode;
  secondary: string | null;
  className?: string;
}) => (
  <div className="flex justify-between gap-3">
    <span className="text-sm text-subtext0">{label}</span>
    <div className="flex flex-col items-end">
      <span className={twMerge("font-bold", className)}>{main}</span>
      {secondary && (
        <span className="text-xs text-subtext0">≈ {secondary}</span>
      )}
    </div>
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

  const valueRow = (
    <Row
      label="Стоит сейчас"
      main={bynPerUsd ? byn(valueUsd.mul(bynPerUsd)) : usd(valueUsd)}
      secondary={bynPerUsd ? usd(valueUsd) : null}
    />
  );

  if (!pnl) {
    return (
      <div className="rounded bg-surface0 p-4 flex flex-col gap-2">
        {valueRow}
        {cryptoAccountId && (
          <p className="text-xs text-subtext0">
            Записывай покупки крипты переводом «Карта → Крипта» — тогда здесь
            появится прибыль/убыток.
          </p>
        )}
      </div>
    );
  }

  const up = pnl.profitByn.gte(0);
  return (
    <div className="rounded bg-surface0 p-4 flex flex-col gap-2">
      <Row
        label="Вложено"
        main={byn(pnl.investedByn)}
        secondary={usd(pnl.investedUsd)}
      />
      {valueRow}
      <div className="border-t border-surface1 pt-2">
        <Row
          label={up ? "Прибыль" : "Убыток"}
          className={up ? "text-green" : "text-red"}
          main={
            <>
              {up ? "▲" : "▼"} {byn(pnl.profitByn, true)}
              {pnl.profitPercent !== null &&
                ` (${pnl.profitPercent >= 0 ? "+" : "−"}${Math.abs(
                  pnl.profitPercent,
                ).toFixed(1)}%)`}
            </>
          }
          secondary={usd(pnl.profitUsd, true)}
        />
      </div>
    </div>
  );
};
