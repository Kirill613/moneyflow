// Daily rate history for trend charts. Fiat comes from the NBRB dynamics API
// (BYN per 1 unit, scale applied), crypto from Binance daily candles (close
// price in USDT, i.e. USD per 1 unit).

export interface RatePoint {
  // start of the day, ms
  time: number;
  value: number;
}

const NBRB = "https://api.nbrb.by";
const BINANCE = ["https://data-api.binance.vision", "https://api.binance.com"];

const isoDay = (date: Date) => date.toISOString().slice(0, 10);

export async function fetchNbrbHistory(
  code: string,
  days: number,
): Promise<RatePoint[]> {
  const meta = await fetch(`${NBRB}/exrates/rates/${code}?parammode=2`);
  if (!meta.ok) throw new Error(`NBRB: no rate for ${code}`);
  const { Cur_ID: id, Cur_Scale: scale } = (await meta.json()) as {
    Cur_ID: number;
    Cur_Scale: number;
  };
  const end = new Date();
  const start = new Date(end.getTime() - days * 86_400_000);
  const response = await fetch(
    `${NBRB}/exrates/rates/dynamics/${id}?startdate=${isoDay(
      start,
    )}&enddate=${isoDay(end)}`,
  );
  if (!response.ok) throw new Error(`NBRB dynamics: ${response.status}`);
  const rows = (await response.json()) as {
    Date: string;
    Cur_OfficialRate: number;
  }[];
  return rows.map((row) => ({
    time: Date.parse(row.Date),
    value: row.Cur_OfficialRate / (scale || 1),
  }));
}

export const fetchBinanceHistory = (code: string, days: number) =>
  fetchBinanceSymbolHistory(`${code}USDT`, days);

// Daily closes of any Binance pair, e.g. "USDTUSD".
export async function fetchBinanceSymbolHistory(
  symbol: string,
  days: number,
): Promise<RatePoint[]> {
  let lastError: unknown = null;
  for (const base of BINANCE) {
    try {
      const response = await fetch(
        `${base}/api/v3/klines?symbol=${symbol}&interval=1d&limit=${Math.min(
          days,
          1000,
        )}`,
      );
      if (!response.ok) throw new Error(`Binance klines: ${response.status}`);
      const candles = (await response.json()) as [number, ...string[]][];
      return candles.map((candle) => ({
        time: candle[0],
        value: Number(candle[4]),
      }));
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Binance failed");
}
