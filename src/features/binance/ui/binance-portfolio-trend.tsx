import { useEffect, useState } from "react";
import { twMerge } from "tailwind-merge";

import { BinanceAssetBalance } from "@shared/api/binance-api";
import { LineChart } from "@shared/ui/charts";
import { DownChevronIcon } from "@shared/ui/icons";

import {
  PortfolioPoint,
  fetchPortfolioHistory,
} from "../model/portfolio-history";

const PERIODS = [
  { days: 7, label: "7д" },
  { days: 30, label: "30д" },
  { days: 365, label: "1г" },
] as const;

interface BinancePortfolioTrendProps {
  holdings: BinanceAssetBalance[];
  usdtPrices: Record<string, string>;
  // changes whenever holdings are refreshed, to drop stale curves
  version: string | null;
}

export const BinancePortfolioTrend = ({
  holdings,
  usdtPrices,
  version,
}: BinancePortfolioTrendProps) => {
  const [open, setOpen] = useState(false);
  const [days, setDays] = useState<number>(30);
  const [cache, setCache] = useState<Record<string, PortfolioPoint[]>>({});
  const [error, setError] = useState<string | null>(null);
  const key = `${version}:${days}`;
  const points = cache[key];

  useEffect(() => {
    if (!open || points) return;
    setError(null);
    fetchPortfolioHistory(holdings, usdtPrices, days)
      .then((result) => setCache((prev) => ({ ...prev, [key]: result })))
      .catch((err) =>
        setError(err instanceof Error ? err.message : "не удалось загрузить"),
      );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, key]);

  const change =
    points && points.length > 1 && points[0].value > 0
      ? ((points[points.length - 1].value - points[0].value) /
          points[0].value) *
        100
      : null;

  return (
    <div className="rounded bg-surface0 p-4 flex flex-col gap-3">
      <button
        type="button"
        className="flex items-center justify-between gap-3 text-left"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
      >
        <span className="font-bold">Динамика портфеля</span>
        <DownChevronIcon
          size="xs"
          className={twMerge(
            "text-overlay0 transition-transform",
            open && "rotate-180",
          )}
        />
      </button>
      {open && (
        <>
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
            {change !== null && (
              <span
                className={twMerge(
                  "text-xs font-bold",
                  change > 0
                    ? "text-green"
                    : change < 0
                    ? "text-red"
                    : "text-subtext0",
                )}
              >
                {change > 0 ? "▲" : change < 0 ? "▼" : "•"}{" "}
                {Math.abs(change).toFixed(2)}%
              </span>
            )}
          </div>
          {points && points.length > 1 ? (
            <LineChart points={points} unit="$" />
          ) : error ? (
            <p className="text-xs text-red">Не удалось загрузить: {error}</p>
          ) : points ? (
            <p className="text-xs text-subtext0">
              Нет монет с меняющейся ценой — только стейблкоины.
            </p>
          ) : (
            <p className="text-xs text-subtext0">Загружаю цены…</p>
          )}
          <p className="text-[11px] text-subtext0">
            Стоимость твоих текущих монет по ценам каждого дня (Binance).
            Прошлые покупки и продажи не учитываются.
          </p>
        </>
      )}
    </div>
  );
};
