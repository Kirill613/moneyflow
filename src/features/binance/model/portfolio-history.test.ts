import { describe, expect, it } from "vitest";

import { aggregatePortfolio } from "./portfolio-history";

describe("aggregatePortfolio", () => {
  it("sums amount x price per day plus stablecoins, on common days only", () => {
    const result = aggregatePortfolio(
      [
        {
          amount: 0.5,
          points: [
            { time: 1, value: 100 },
            { time: 2, value: 110 },
            { time: 3, value: 120 },
          ],
        },
        {
          amount: 10,
          points: [
            { time: 2, value: 2 },
            { time: 3, value: 3 },
          ],
        },
      ],
      40,
    );
    expect(result).toEqual([
      { time: 2, value: 55 + 20 + 40 },
      { time: 3, value: 60 + 30 + 40 },
    ]);
  });

  it("is empty without volatile series", () => {
    expect(aggregatePortfolio([], 100)).toEqual([]);
  });
});
