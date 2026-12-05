import { describe, expect, it } from "vitest";

import { changePercent, historyUnit } from "./history";

describe("rate history helpers", () => {
  it("computes the change over the period", () => {
    expect(
      changePercent([
        { time: 1, value: 2 },
        { time: 2, value: 3 },
        { time: 3, value: 2.5 },
      ]),
    ).toBeCloseTo(25);
    expect(changePercent([{ time: 1, value: 2 }])).toBe(null);
    expect(changePercent(null)).toBe(null);
  });

  it("quotes crypto in USD except USDT", () => {
    expect(historyUnit("TON")).toBe("$");
    expect(historyUnit("USDT")).toBe("BYN");
    expect(historyUnit("EUR")).toBe("BYN");
  });
});
