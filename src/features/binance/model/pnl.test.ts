import { Decimal } from "decimal.js";
import { describe, expect, it } from "vitest";

import { getCryptoPnl } from "./pnl";

const codes: Record<string, string> = {
  card: "BYN",
  dollars: "USD",
  crypto: "USDT",
};
const rates = { BYN: "1", USD: "3", USDT: "3" };

describe("getCryptoPnl", () => {
  it("compares net invested with current value", () => {
    const pnl = getCryptoPnl(
      "crypto",
      [
        {
          fromAccount: { accountId: "card", amount: "3000" },
          toAccount: { accountId: "crypto", amount: "980" },
        },
        {
          fromAccount: { accountId: "dollars", amount: "100" },
          toAccount: { accountId: "crypto", amount: "100" },
        },
        {
          fromAccount: { accountId: "crypto", amount: "50" },
          toAccount: { accountId: "card", amount: "140" },
        },
      ],
      (id) => codes[id],
      rates,
      new Decimal("1200"),
    );
    expect(pnl?.investedByn.toString()).toBe("3160");
    expect(pnl?.investedUsd.toString()).toBe("1030");
    expect(pnl?.valueByn.toString()).toBe("3600");
    expect(pnl?.profitByn.toString()).toBe("440");
    expect(pnl?.profitUsd.toString()).toBe("170");
    expect(pnl?.profitPercent).toBeCloseTo(13.92, 2);
  });

  it("returns null when no transfers touch the crypto account", () => {
    expect(
      getCryptoPnl("crypto", [], (id) => codes[id], rates, new Decimal(1)),
    ).toBe(null);
  });
});
