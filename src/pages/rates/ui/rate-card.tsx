import { Decimal } from "decimal.js";
import { useState } from "react";
import { twMerge } from "tailwind-merge";

import { changePercent, historyUnit, useRateHistory } from "../model/history";

import { RateChart } from "./rate-chart";
import { Sparkline } from "./sparkline";

const PERIODS = [
  { days: 7, label: "7д" },
  { days: 30, label: "30д" },
  { days: 365, label: "1г" },
] as const;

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
}

export const RateCard = ({
  code,
  symbol,
  source,
  rate,
  usdRate,
}: RateCardProps) => {
  const [expanded, setExpanded] = useState(false);
  const [days, setDays] = useState<number>(30);
  const unit = historyUnit(code);
  const month = useRateHistory(code, 30);
  const selected = useRateHistory(code, days, expanded);
  const change = changePercent(month.points);
  const selectedChange = changePercent(selected.points);

  const changeLabel = (value: number | null, period: string) =>
    value === null ? null : (
      <span
        className={twMerge(
          "text-xs font-bold",
          value > 0 ? "text-green" : value < 0 ? "text-red" : "text-subtext0",
        )}
      >
        {value > 0 ? "▲" : value < 0 ? "▼" : "•"} {Math.abs(value).toFixed(2)}%{" "}
        <span className="font-medium text-subtext0">{period}</span>
      </span>
    );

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
          <span className="text-xs text-subtext0 truncate">
            {symbol.trim() !== code ? `${symbol} · ` : ""}
            {source}
          </span>
        </div>
        <Sparkline points={month.points} />
        <div className="flex flex-col items-end shrink-0">
          <span className="font-bold">
            {rate ? `${formatRate(rate)} BYN` : "нет курса"}
          </span>
          {changeLabel(change, "30д") ??
            (rate && usdRate && code !== "USD" && (
              <span className="text-xs text-subtext0">
                ≈ ${formatRate(rate.div(usdRate))}
              </span>
            ))}
        </div>
      </button>
      {expanded && (
        <div className="flex flex-col gap-3 border-t border-surface1 pt-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex gap-1 p-1 bg-base-color rounded">
              {PERIODS.map((period) => (
                <button
                  key={period.days}
                  type="button"
                  onClick={() => setDays(period.days)}
                  className={twMerge(
                    "px-3 py-1 rounded text-xs font-medium",
                    days === period.days
                      ? "bg-lavender text-crust"
                      : "text-text active:bg-surface1",
                  )}
                >
                  {period.label}
                </button>
              ))}
            </div>
            {changeLabel(
              selectedChange,
              PERIODS.find((period) => period.days === days)?.label ?? "",
            )}
          </div>
          {selected.points && selected.points.length > 1 ? (
            <RateChart points={selected.points} unit={unit} />
          ) : selected.error ? (
            <p className="text-xs text-red">
              Не удалось загрузить историю: {selected.error}
            </p>
          ) : (
            <p className="text-xs text-subtext0">Загружаю историю…</p>
          )}
          <p className="text-[11px] text-subtext0">
            {unit === "$"
              ? "Цена в долларах по дневным свечам Binance."
              : "Официальный курс НБРБ за 1 единицу, в BYN."}
          </p>
        </div>
      )}
    </div>
  );
};
