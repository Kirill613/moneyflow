// Public Binance market data. data-api.binance.vision is Binance's official
// market-data-only mirror: it needs no API key, sends CORS headers and stays
// reachable where api.binance.com is blocked, so it is tried first.
const BASE_URLS = [
  "https://data-api.binance.vision",
  "https://api.binance.com",
];

export interface BinancePrice {
  symbol: string;
  price: string;
}

/**
 * Fetches the last price of every given trading pair (e.g. "BTCUSDT") in a
 * single request. Pairs Binance doesn't list are rejected by the API as a
 * whole, so callers should pass known pairs only.
 */
export async function fetchBinancePrices(
  symbols: string[],
): Promise<BinancePrice[]> {
  if (symbols.length === 0) {
    return [];
  }
  const query = encodeURIComponent(JSON.stringify(symbols));
  let lastError: unknown = null;
  for (const baseUrl of BASE_URLS) {
    try {
      const response = await fetch(
        `${baseUrl}/api/v3/ticker/price?symbols=${query}`,
      );
      if (!response.ok) {
        throw new Error(`Binance API responded with status ${response.status}`);
      }
      return (await response.json()) as BinancePrice[];
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error("Binance API is unreachable");
}
