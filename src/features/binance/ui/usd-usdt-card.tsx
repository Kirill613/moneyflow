import { useState } from "react";

import {
  ChangeLabel,
  TrendPanel,
  changePercent,
  useRateHistory,
} from "@entities/currency-conversion";

import { Sparkline } from "@shared/ui/charts";

// How many USDT one dollar buys, styled like the rate cards above.
export const UsdUsdtCard = () => {
  const [expanded, setExpanded] = useState(false);
  const month = useRateHistory("USD", 30, true, "usd-usdt");
  const last = month.points?.[month.points.length - 1]?.value ?? null;

  return (
    <div className="rounded bg-surface0 p-4 flex flex-col gap-3">
      <button
        type="button"
        className="flex items-center justify-between gap-3 text-left"
        onClick={() => setExpanded((value) => !value)}
        aria-expanded={expanded}
      >
        <div className="flex flex-col min-w-0">
          <span className="font-bold">USD → USDT</span>
          <span className="text-xs text-subtext0">Binance</span>
        </div>
        <Sparkline points={month.points} />
        <div className="flex flex-col items-end shrink-0">
          <span className="font-bold">
            {last ? `${last.toFixed(4)} USDT` : "нет курса"}
          </span>
          <ChangeLabel value={changePercent(month.points)} period="30д" />
        </div>
      </button>
      {expanded && <TrendPanel code="USD" source="usd-usdt" />}
    </div>
  );
};
