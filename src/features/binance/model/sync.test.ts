import { Decimal } from "decimal.js";
import { describe, expect, it } from "vitest";

import { getHoldingsTotalUsd, getSyncedInitialBalance } from "./sync";

describe("binance account sync", () => {
  it("sums holdings priced in USDT and skips unpriced ones", () => {
    const total = getHoldingsTotalUsd(
      [
        { asset: "BTC", amount: "0.5" },
        { asset: "USDT", amount: "100" },
        { asset: "WEIRD", amount: "999" },
      ],
      { BTC: "40000", USDT: "1" },
    );
    expect(total.toString()).toBe("20100");
  });

  it("offsets the account's own transactions so the balance equals the total", () => {
    expect(
      getSyncedInitialBalance(
        new Decimal("20100"),
        "USD",
        { USD: "3" },
        "-50",
        2,
      ),
    ).toBe("20150.00");
  });

  it("converts into a BYN account", () => {
    expect(
      getSyncedInitialBalance(
        new Decimal("100"),
        "BYN",
        { BYN: "1", USD: "3.0329" },
        "0",
        2,
      ),
    ).toBe("303.29");
  });

  it("gives null without a currency code or rate", () => {
    expect(
      getSyncedInitialBalance(new Decimal("1"), undefined, {}, "0", 2),
    ).toBe(null);
    expect(
      getSyncedInitialBalance(new Decimal("1"), "EUR", { USD: "3" }, "0", 2),
    ).toBe(null);
  });

  it("needs no rates for USD and USDT accounts", () => {
    expect(
      getSyncedInitialBalance(new Decimal("508.9"), "USDT", {}, "0", 2),
    ).toBe("508.90");
  });
});
