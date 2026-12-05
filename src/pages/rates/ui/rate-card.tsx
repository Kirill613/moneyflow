import { Decimal } from "decimal.js";
import { useState } from "react";

import {
  ChangeLabel,
  TrendPanel,
  changePercent,
  historySource,
  useRateHistory,
} from "@entities/currency-conversion";

import { Sparkline } from "@shared/ui/charts";

const formatRate = (value: Decimal) => {
  if (value.gte(1000)) return value.toFixed(0);
  if (value.gte(1)) return value.toFixed(4).replace(/\.?0+$/, "");
  return value.toSignificantDigits(4).toString();
};

interface RateCardProps {
  code: string;
  symbol: string;
  source: string;
  rate: Decimal | null;
  usdRate: Decimal | null;
  // crypto layout: "≈ $" under the BYN price, the 30d change on the left
  usdBelow?: boolean;
}

export const RateCard = ({
  code,
  symbol,
  source,
  rate,
  usdRate,
  usdBelow = false,
}: RateCardProps) => {
  const [expanded, setExpanded] = useState(false);
  const month = useRateHistory(code, 30);
  const change = changePercent(month.points);

  return (
    <div className="rounded bg-surface0 p-4 flex flex-col gap-3">
      <button
        type="button"
        className="flex items-center justify-between gap-3 text-left"
        onClick={() => setExpanded((value) => !value)}
        aria-expanded={expanded}
      >
        <div className="flex flex-col min-w-0">
          <span className="font-bold">{code}</span>
          {usdBelow ? (
            <ChangeLabel value={change} period="30д" />
          ) : (
            <span className="text-xs text-subtext0 truncate">
              {symbol.trim() !== code ? `${symbol} · ` : ""}
              {source}
            </span>
          )}
        </div>
        <Sparkline points={month.points} />
        <div className="flex flex-col items-end shrink-0">
          <span className="font-bold">
            {rate ? `${formatRate(rate)} BYN` : "нет курса"}
          </span>
          {usdBelow ? (
            rate &&
            usdRate && (
              <span className="text-xs text-subtext0">
                ≈ ${formatRate(rate.div(usdRate))}
              </span>
            )
          ) : change !== null ? (
            <ChangeLabel value={change} period="30д" />
          ) : (
            rate &&
            usdRate &&
            code !== "USD" && (
              <span className="text-xs text-subtext0">
                ≈ ${formatRate(rate.div(usdRate))}
              </span>
            )
          )}
        </div>
      </button>
      {expanded && <TrendPanel code={code} source={historySource(code)} />}
    </div>
  );
};
