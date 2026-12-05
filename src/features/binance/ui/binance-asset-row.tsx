import { Decimal } from "decimal.js";
import { useState } from "react";

import {
  ChangeLabel,
  TrendPanel,
  changePercent,
  useRateHistory,
} from "@entities/currency-conversion";

import { Sparkline } from "@shared/ui/charts";

const STABLECOINS = new Set(["USDT", "USDC", "FDUSD", "BUSD", "DAI", "TUSD"]);

const formatAmount = (value: Decimal) =>
  value.gte(1)
    ? value.toFixed(4).replace(/\.?0+$/, "")
    : value.toSignificantDigits(4).toString();

interface BinanceAssetRowProps {
  asset: string;
  amount: Decimal;
  usd: Decimal | null;
  bynPerUsd: Decimal | null;
}

// One held coin: amount, value, and its own price trend (sparkline + 30d
// change; tap for the full chart). Stablecoins and unpriced coins get none.
export const BinanceAssetRow = ({
  asset,
  amount,
  usd,
  bynPerUsd,
}: BinanceAssetRowProps) => {
  const [expanded, setExpanded] = useState(false);
  const hasTrend = usd !== null && !STABLECOINS.has(asset);
  const month = useRateHistory(asset, 30, hasTrend, "binance");
  const change = hasTrend ? changePercent(month.points) : null;

  const content = (
    <>
      <div className="flex flex-col min-w-0">
        <span className="font-bold">{asset}</span>
        <span className="text-xs text-subtext0">{formatAmount(amount)}</span>
      </div>
      {hasTrend && <Sparkline points={month.points} />}
      <div className="flex flex-col items-end shrink-0">
        <span className="font-bold">
          {usd === null
            ? "нет цены"
            : bynPerUsd
            ? `${usd.mul(bynPerUsd).toFixed(2)} BYN`
            : `$${usd.toFixed(2)}`}
        </span>
        {change !== null ? (
          <ChangeLabel value={change} period="30д" />
        ) : (
          usd !== null &&
          bynPerUsd && (
            <span className="text-xs text-subtext0">≈ ${usd.toFixed(2)}</span>
          )
        )}
      </div>
    </>
  );

  return (
    <div className="rounded bg-surface0 p-4 flex flex-col gap-3">
      {hasTrend ? (
        <button
          type="button"
          className="flex items-center justify-between gap-3 text-left"
          onClick={() => setExpanded((value) => !value)}
          aria-expanded={expanded}
        >
          {content}
        </button>
      ) : (
        <div className="flex items-center justify-between gap-3">{content}</div>
      )}
      {expanded && <TrendPanel code={asset} source="binance" />}
    </div>
  );
};
