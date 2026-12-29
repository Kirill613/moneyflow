import { describe, expect, it } from "vitest";

import type {
  BankNotifyResult,
  ParsedOperation,
} from "@shared/api/bank-notify-api";

import {
  DUPLICATE_WINDOW_MS,
  PRINT_TTL_MS,
  dropDuplicates,
  printOf,
  prunePrints,
} from "./dedupe";

const T0 = 1_766_800_000_000;
const PUSH = "by.alfabank.insync3";
const SMS = "sms:Alfa-Bank";

let seq = 0;
const op = (
  pkg: string,
  at: number,
  parsed: Partial<ParsedOperation> = {},
): BankNotifyResult => {
  seq += 1;
  return {
    id: `r${seq}`,
    pkg,
    postedAt: at,
    text: "",
    parsed: {
      is_transaction: true,
      type: "expense",
      kind: "purchase",
      amount: "40.00",
      currency: "BYN",
      account_amount: null,
      account_currency: null,
      card_last4: "1491",
      merchant: "",
      category_id: "none",
      ...parsed,
    },
  };
};

const ids = (results: BankNotifyResult[]) => results.map((r) => r.id);

describe("dropDuplicates", () => {
  it("keeps the SMS of a push and SMS of one operation", () => {
    const push = op(PUSH, T0);
    const sms = op(SMS, T0 + 20_000, { amount: "40", merchant: "EVROOPT" });
    const result = dropDuplicates([push, sms], []);
    expect(ids(result.kept)).toEqual([sms.id]);
    expect(result.duplicates).toEqual([push.id]);
  });

  it("keeps equal operations from one source", () => {
    const a = op(SMS, T0);
    const b = op(SMS, T0 + 10_000);
    expect(ids(dropDuplicates([a, b], []).kept)).toEqual([a.id, b.id]);
  });

  it("pairs each copy once: two purchases by push and SMS give two", () => {
    const results = [
      op(PUSH, T0),
      op(PUSH, T0 + 5_000),
      op(SMS, T0 + 15_000),
      op(SMS, T0 + 20_000),
    ];
    const result = dropDuplicates(results, []);
    expect(result.kept).toHaveLength(2);
    expect(result.kept.every((r) => r.pkg === SMS)).toBe(true);
  });

  it("keeps both outside the window", () => {
    const push = op(PUSH, T0);
    const sms = op(SMS, T0 + DUPLICATE_WINDOW_MS + 1);
    expect(dropDuplicates([push, sms], []).kept).toHaveLength(2);
  });

  it("keeps both when amount, card or type differ", () => {
    const push = op(PUSH, T0);
    expect(
      dropDuplicates([push, op(SMS, T0, { amount: "41.00" })], []).kept,
    ).toHaveLength(2);
    expect(
      dropDuplicates([push, op(SMS, T0, { card_last4: "6638" })], []).kept,
    ).toHaveLength(2);
    expect(
      dropDuplicates([push, op(SMS, T0, { type: "income" })], []).kept,
    ).toHaveLength(2);
  });

  it("drops a late SMS of an operation already added from push", () => {
    const push = op(PUSH, T0);
    const sms = op(SMS, T0 + 60_000);
    const result = dropDuplicates([sms], [printOf(push)]);
    expect(result.kept).toHaveLength(0);
    expect(result.duplicates).toEqual([sms.id]);
    expect(result.recent[0].matched).toBe(true);
  });

  it("does not use a matched print twice", () => {
    const push = op(PUSH, T0);
    const recent = [{ ...printOf(push), matched: true }];
    expect(dropDuplicates([op(SMS, T0 + 1_000)], recent).kept).toHaveLength(1);
  });

  it("does not drop against a print from the same source", () => {
    const earlier = op(SMS, T0);
    expect(
      dropDuplicates([op(SMS, T0 + 1_000)], [printOf(earlier)]).kept,
    ).toHaveLength(1);
  });
});

describe("prunePrints", () => {
  it("forgets old prints", () => {
    const old = printOf(op(PUSH, T0));
    const fresh = printOf(op(PUSH, T0 + PRINT_TTL_MS));
    expect(prunePrints([old, fresh], T0 + PRINT_TTL_MS + 1)).toEqual([fresh]);
  });
});
