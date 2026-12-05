import { describe, expect, it } from "vitest";

import { buildCryptoBynPerUnit, convertAmount } from "./convert";

describe("buildCryptoBynPerUnit", () => {
  it("bridges USDT prices to BYN through the NBRB USD rate", () => {
    const result = buildCryptoBynPerUnit({ BTC: "40000", TON: "1.5" }, "3");
    expect(result).toEqual({ USDT: "3", BTC: "120000", TON: "4.5" });
  });

  it("returns nothing without a USD rate", () => {
    expect(buildCryptoBynPerUnit({ BTC: "40000" }, undefined)).toEqual({});
  });

  it("works with convertAmount for crypto to fiat", () => {
    const rates = {
      BYN: "1",
      USD: "3",
      ...buildCryptoBynPerUnit({ BTC: "40000" }, "3"),
    };
    expect(convertAmount("0.5", "BTC", "USD", rates)?.toString()).toBe("20000");
    expect(convertAmount("0.5", "BTC", "BYN", rates)?.toString()).toBe("60000");
  });
});
