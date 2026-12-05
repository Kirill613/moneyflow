import { Capacitor, CapacitorHttp } from "@capacitor/core";

// Signed (USER_DATA) endpoints live on api.binance.com only. On the device
// requests go through the native HTTP client, which is not subject to CORS;
// in the web dev build they go through the Vite proxy (see vite.config.ts).
const NATIVE_BASE_URL = "https://api.binance.com";
const WEB_DEV_BASE_URL = "/binance-proxy";

export interface BinanceCredentials {
  apiKey: string;
  apiSecret: string;
}

export interface BinanceAssetBalance {
  asset: string;
  amount: string;
}

class BinanceApiError extends Error {}

const baseUrl = () =>
  Capacitor.isNativePlatform() ? NATIVE_BASE_URL : WEB_DEV_BASE_URL;

async function request(
  method: "GET" | "POST",
  path: string,
  query: string,
  headers: Record<string, string> = {},
): Promise<unknown> {
  const url = `${baseUrl()}${path}${query ? `?${query}` : ""}`;
  let status: number;
  let data: unknown;
  if (Capacitor.isNativePlatform()) {
    const response = await CapacitorHttp.request({ method, url, headers });
    status = response.status;
    data =
      typeof response.data === "string"
        ? JSON.parse(response.data || "null")
        : response.data;
  } else {
    const response = await fetch(url, { method, headers });
    status = response.status;
    data = await response.json().catch(() => null);
  }
  if (status < 200 || status >= 300) {
    // the dev proxy answers 5xx without a Binance body when it can't reach
    // api.binance.com at all
    if (data === null && status >= 500) {
      throw new BinanceApiError(
        "api.binance.com недоступен из этой сети (VPN или блокировка?)",
      );
    }
    const message =
      data && typeof data === "object" && "msg" in data
        ? String((data as { msg: unknown }).msg)
        : `HTTP ${status}`;
    throw new BinanceApiError(message);
  }
  return data;
}

export async function hmacSha256Hex(
  secret: string,
  message: string,
): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(message),
  );
  return [...new Uint8Array(signature)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

// Binance rejects requests whose timestamp drifts from its clock, so the
// timestamp is taken from the server instead of the phone.
async function serverTime(): Promise<number> {
  const data = (await request("GET", "/api/v3/time", "")) as {
    serverTime: number;
  };
  return data.serverTime;
}

async function signedRequest(
  method: "GET" | "POST",
  path: string,
  credentials: BinanceCredentials,
  params: Record<string, string> = {},
): Promise<unknown> {
  const timestamp = await serverTime();
  const query = new URLSearchParams({
    ...params,
    recvWindow: "10000",
    timestamp: String(timestamp),
  }).toString();
  const signature = await hmacSha256Hex(credentials.apiSecret, query);
  return request(method, path, `${query}&signature=${signature}`, {
    "X-MBX-APIKEY": credentials.apiKey,
  });
}

const addAmount = (
  totals: Map<string, number>,
  asset: string,
  amount: number,
) => {
  if (!Number.isFinite(amount) || amount === 0) return;
  totals.set(asset, (totals.get(asset) ?? 0) + amount);
};

/**
 * Returns the non-zero holdings of the Spot and Funding wallets merged per
 * asset. Simple Earn flexible positions held in Spot as "LD<ASSET>" are
 * folded into their underlying asset.
 */
export async function fetchBinanceHoldings(
  credentials: BinanceCredentials,
): Promise<BinanceAssetBalance[]> {
  const totals = new Map<string, number>();

  const account = (await signedRequest("GET", "/api/v3/account", credentials, {
    omitZeroBalances: "true",
  })) as { balances: { asset: string; free: string; locked: string }[] };
  for (const balance of account.balances) {
    const asset = balance.asset.startsWith("LD")
      ? balance.asset.slice(2)
      : balance.asset;
    addAmount(totals, asset, Number(balance.free) + Number(balance.locked));
  }

  const funding = (await signedRequest(
    "POST",
    "/sapi/v1/asset/get-funding-asset",
    credentials,
  )) as { asset: string; free: string; locked: string; freeze: string }[];
  for (const balance of funding) {
    addAmount(
      totals,
      balance.asset,
      Number(balance.free) + Number(balance.locked) + Number(balance.freeze),
    );
  }

  return [...totals.entries()].map(([asset, amount]) => ({
    asset,
    amount: String(amount),
  }));
}
