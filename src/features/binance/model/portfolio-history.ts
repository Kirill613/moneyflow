import { Decimal } from "decimal.js";

import { BinanceAssetBalance } from "@shared/api/binance-api";
import { fetchBinanceHistory } from "@shared/api/rate-history-api";

export interface PortfolioPoint {
  time: number;
  value: number;
}

const STABLECOINS = new Set(["USDT", "USDC", "FDUSD", "BUSD", "DAI", "TUSD"]);
// fetching a candle series per coin; tiny positions don't move the curve
const MAX_SERIES = 12;
const MIN_USD = 1;

interface AssetSeries {
  amount: number;
  points: PortfolioPoint[];
}

/**
 * Sums amount × daily close across assets, keeping only days every series
 * has, plus a constant USD part (stablecoins).
 */
export function aggregatePortfolio(
  series: AssetSeries[],
  constantUsd: number,
): PortfolioPoint[] {
  if (series.length === 0) return [];
  const sums = new Map<number, { total: number; count: number }>();
  for (const { amount, points } of series) {
    for (const point of points) {
      const entry = sums.get(point.time) ?? { total: 0, count: 0 };
      entry.total += amount * point.value;
      entry.count += 1;
      sums.set(point.time, entry);
    }
  }
  return [...sums.entries()]
    .filter(([, entry]) => entry.count === series.length)
    .sort(([a], [b]) => a - b)
    .map(([time, entry]) => ({ time, value: entry.total + constantUsd }));
}

/**
 * Value in USD of the current holdings at each day's closing price over the
 * last `days` days. Holdings changes in the past are not reflected.
 */
export async function fetchPortfolioHistory(
  holdings: BinanceAssetBalance[],
  usdtPrices: Record<string, string>,
  days: number,
): Promise<PortfolioPoint[]> {
  let constantUsd = 0;
  const volatile: { asset: string; amount: number; usd: number }[] = [];
  for (const { asset, amount } of holdings) {
    const quantity = Number(amount);
    if (STABLECOINS.has(asset)) {
      constantUsd += quantity;
      continue;
    }
    const price = usdtPrices[asset];
    if (!price) continue;
    const usd = new Decimal(amount).mul(price).toNumber();
    if (usd >= MIN_USD) volatile.push({ asset, amount: quantity, usd });
  }
  volatile.sort((a, b) => b.usd - a.usd);
  const series = await Promise.all(
    volatile.slice(0, MAX_SERIES).map(async ({ asset, amount }) => ({
      amount,
      points: await fetchBinanceHistory(asset, days),
    })),
  );
  if (series.length === 0) {
    return [];
  }
  return aggregatePortfolio(series, constantUsd);
}
