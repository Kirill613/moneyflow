import { describe, expect, it } from "vitest";

import type {
  BankNotifyResult,
  ParsedOperation,
} from "@shared/api/bank-notify-api";

import { PAIR_WINDOW_MS, PlanContext, planResults } from "./plan";

const T0 = 1_766_800_000_000;

let seq = 0;
const op = (
  overrides: Partial<ParsedOperation> & { at?: number } = {},
): BankNotifyResult => {
  const { at = T0, ...parsed } = overrides;
  seq += 1;
  return {
    id: `r${seq}`,
    pkg: "sms:Alfa-Bank",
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
      merchant: "SHOP EVROOPT",
      category_id: "food",
      ...parsed,
    },
  };
};

const context: PlanContext = {
  config: {
    cardAccounts: { "1491": "alfa-main", "6638": "alfa-second" },
    defaultAccountId: "alfa-main",
    defaultExpenseCategoryId: "other",
    defaultIncomeCategoryId: "salary",
  },
  accounts: {
    "alfa-main": { currencyId: "byn" },
    "alfa-second": { currencyId: "byn" },
    cash: { currencyId: "byn" },
  },
  currencyCodes: { byn: "BYN" },
  currencyPrecision: { byn: 2 },
  bynPerUnit: { BYN: "1" },
  expenseCategoryIds: ["food", "other"],
  incomeCategoryIds: ["salary"],
  cashAccountId: "cash",
};

const LATER = T0 + PAIR_WINDOW_MS + 1;

describe("planResults", () => {
  it("adds a purchase as an expense", () => {
    const plan = planResults([op()], context, LATER);
    expect(plan.actions).toHaveLength(1);
    expect(plan.actions[0].kind).toBe("single");
  });

  it("joins a debit and a credit between own cards into one transfer", () => {
    const debit = op({ kind: "transfer", merchant: "TRANSFERS AK AM" });
    const credit = op({
      kind: "transfer",
      type: "income",
      card_last4: "6638",
      merchant: "",
      at: T0 + 5_000,
    });
    const plan = planResults([credit, debit], context, LATER);
    expect(plan.actions).toEqual([
      {
        kind: "transfer",
        ids: [debit.id, credit.id],
        transfer: {
          title: "Перевод между своими картами",
          fromAccount: { accountId: "alfa-main", amount: "40.00" },
          toAccount: { accountId: "alfa-second", amount: "40.00" },
          datetime: T0,
        },
      },
    ]);
  });

  it("does not pair different amounts", () => {
    const plan = planResults(
      [
        op({ kind: "transfer" }),
        op({
          kind: "transfer",
          type: "income",
          card_last4: "6638",
          amount: "41",
        }),
      ],
      context,
      LATER,
    );
    expect(plan.actions.map((a) => a.kind)).toEqual(["review", "review"]);
  });

  it("does not pair operations far apart in time", () => {
    const plan = planResults(
      [
        op({ kind: "transfer" }),
        op({
          kind: "transfer",
          type: "income",
          card_last4: "6638",
          at: T0 + PAIR_WINDOW_MS + 60_000,
        }),
      ],
      context,
      T0 + 3 * PAIR_WINDOW_MS,
    );
    expect(plan.actions.map((a) => a.kind)).toEqual(["review", "review"]);
  });

  it("does not pair two operations on the same account", () => {
    const plan = planResults(
      [op({ kind: "transfer" }), op({ kind: "transfer", type: "income" })],
      context,
      LATER,
    );
    expect(plan.actions.map((a) => a.kind)).toEqual(["review", "review"]);
  });

  it("holds a fresh one-sided transfer while its pair may come", () => {
    const transfer = op({ kind: "transfer" });
    const plan = planResults([transfer], context, T0 + 60_000);
    expect(plan.held).toEqual([transfer.id]);
    expect(plan.actions).toEqual([]);
  });

  it("sends an old one-sided transfer to review with its account and amount", () => {
    const plan = planResults(
      [op({ kind: "transfer", type: "income", merchant: "" })],
      context,
      LATER,
    );
    expect(plan.actions[0]).toMatchObject({
      kind: "review",
      item: { accountId: "alfa-main", amount: "40.00" },
    });
  });

  it("records a cash withdrawal as a transfer to the cash account", () => {
    const plan = planResults(
      [op({ kind: "cash_withdrawal", amount: "5000", merchant: "ALFA ATM" })],
      context,
      LATER,
    );
    expect(plan.actions[0]).toMatchObject({
      kind: "transfer",
      transfer: {
        title: "Снятие наличных",
        fromAccount: { accountId: "alfa-main", amount: "5000.00" },
        toAccount: { accountId: "cash", amount: "5000.00" },
      },
    });
  });

  it("records a cash withdrawal as an expense when no cash account is set", () => {
    const plan = planResults(
      [op({ kind: "cash_withdrawal" })],
      { ...context, cashAccountId: null },
      LATER,
    );
    expect(plan.actions[0].kind).toBe("single");
  });

  it("does not pair a purchase with a credit of the same amount", () => {
    const plan = planResults(
      [
        op({ kind: "purchase" }),
        op({
          kind: "transfer",
          type: "income",
          card_last4: "6638",
          at: T0 + 1000,
        }),
      ],
      context,
      LATER + 1000,
    );
    expect(plan.actions.map((a) => a.kind)).toEqual(["single", "review"]);
  });

  it("treats results without a kind as purchases", () => {
    const legacy = op();
    delete legacy.parsed.kind;
    expect(planResults([legacy], context, LATER).actions[0].kind).toBe(
      "single",
    );
  });
});
