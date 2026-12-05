import { useState } from "react";
import { twMerge } from "tailwind-merge";

import { LineChart } from "@shared/ui/charts";

import {
  HistorySource,
  changePercent,
  historyUnit,
  useRateHistory,
} from "../model/history";

const PERIODS = [
  { days: 7, label: "7д" },
  { days: 30, label: "30д" },
  { days: 365, label: "1г" },
] as const;

export const ChangeLabel = ({
  value,
  period,
}: {
  value: number | null;
  period?: string;
}) =>
  value === null ? null : (
    <span
      className={twMerge(
        "text-xs font-bold",
        value > 0 ? "text-green" : value < 0 ? "text-red" : "text-subtext0",
      )}
    >
      {value > 0 ? "▲" : value < 0 ? "▼" : "•"} {Math.abs(value).toFixed(2)}%
      {period && <span className="font-medium text-subtext0"> {period}</span>}
    </span>
  );

interface TrendPanelProps {
  code: string;
  source: HistorySource;
}

// Period switch + full line chart for one rate; shown inside an expanded card.
export const TrendPanel = ({ code, source }: TrendPanelProps) => {
  const [days, setDays] = useState<number>(30);
  const selected = useRateHistory(code, days, true, source);
  const unit = historyUnit(code, source);
  return (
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
        <ChangeLabel
          value={changePercent(selected.points)}
          period={PERIODS.find((period) => period.days === days)?.label}
        />
      </div>
      {selected.points && selected.points.length > 1 ? (
        <LineChart points={selected.points} unit={unit} />
      ) : selected.error ? (
        <p className="text-xs text-red">
          Не удалось загрузить историю: {selected.error}
        </p>
      ) : (
        <p className="text-xs text-subtext0">Загружаю историю…</p>
      )}
      <p className="text-[11px] text-subtext0">
        {source === "binance"
          ? "Цена в долларах по дневным свечам Binance."
          : source === "usd-usdt"
          ? "Сколько USDT за 1 доллар (пара USDT/USD на Binance)."
          : "Официальный курс НБРБ за 1 единицу, в BYN."}
      </p>
    </div>
  );
};
