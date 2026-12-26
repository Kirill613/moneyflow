import { describe, expect, it } from "vitest";

import type {
  BankNotifyResult,
  ParsedOperation,
} from "@shared/api/bank-notify-api";

import {
  BuildContext,
  buildTransaction,
  learnCategories,
  normalizeTitle,
} from "./build-transaction";

const parsed = (overrides: Partial<ParsedOperation> = {}): ParsedOperation => ({
  is_transaction: true,
  type: "expense",
  amount: "12.5",
  currency: "BYN",
  account_amount: null,
  account_currency: null,
  card_last4: "1234",
  merchant: "Евроопт",
  category_id: "food",
  ...overrides,
});

const result = (
  overrides: Partial<ParsedOperation> = {},
): BankNotifyResult => ({
  id: "n1",
  pkg: "by.alfabank.insync3",
  postedAt: 1_766_800_000_000,
  text: "Оплата 12.50 BYN",
  parsed: parsed(overrides),
});

const context = (overrides: Partial<BuildContext> = {}): BuildContext => ({
  config: {
    cardAccounts: { "1234": "card-byn", "9999": "card-usd" },
    defaultAccountId: "card-byn",
    defaultExpenseCategoryId: "other",
    defaultIncomeCategoryId: "salary",
  },
  accounts: {
    "card-byn": { currencyId: "byn" },
    "card-usd": { currencyId: "usd" },
    cash: { currencyId: "byn" },
  },
  currencyCodes: { byn: "BYN", usd: "USD" },
  currencyPrecision: { byn: 2, usd: 2 },
  bynPerUnit: { BYN: "1", USD: "3", EUR: "3.5" },
  expenseCategoryIds: ["food", "other"],
  incomeCategoryIds: ["salary", "gift"],
  ...overrides,
});

const ok = (built: ReturnType<typeof buildTransaction>) => {
  if (!built.ok) throw new Error(built.reason);
  return built.transaction;
};

describe("buildTransaction", () => {
  it("maps a BYN purchase onto the card's account", () => {
    expect(ok(buildTransaction(result(), context()))).toEqual({
      type: "expense",
      title: "Евроопт",
      accountId: "card-byn",
      categoryId: "food",
      amount: "12.50",
      datetime: 1_766_800_000_000,
    });
  });

  it("uses the default account for an unknown card", () => {
    expect(
      ok(buildTransaction(result({ card_last4: "0000" }), context())).accountId,
    ).toBe("card-byn");
  });

  it("fails without a card match, default account or single account", () => {
    const built = buildTransaction(
      result({ card_last4: null }),
      context({
        config: { ...context().config, defaultAccountId: null },
      }),
    );
    expect(built.ok).toBe(false);
  });

  it("falls back to the default category when the model found none", () => {
    expect(
      ok(buildTransaction(result({ category_id: "none" }), context()))
        .categoryId,
    ).toBe("other");
  });

  it("does not take an income category for an expense", () => {
    expect(
      ok(buildTransaction(result({ category_id: "salary" }), context()))
        .categoryId,
    ).toBe("other");
  });

  it("records income with an income category", () => {
    const tx = ok(
      buildTransaction(
        result({
          type: "income",
          category_id: "gift",
          merchant: "Перевод от Олега",
        }),
        context(),
      ),
    );
    expect(tx.type).toBe("income");
    expect(tx.categoryId).toBe("gift");
  });

  it("prefers the debited amount in the card currency", () => {
    const tx = ok(
      buildTransaction(
        result({
          amount: "10",
          currency: "USD",
          account_amount: "31.20",
          account_currency: "BYN",
        }),
        context(),
      ),
    );
    expect(tx.amount).toBe("31.20");
    expect(tx.title).toBe("Евроопт (10 USD)");
  });

  it("converts a foreign amount with NBRB rates when no debit amount is given", () => {
    const tx = ok(
      buildTransaction(result({ amount: "10", currency: "EUR" }), context()),
    );
    expect(tx.amount).toBe("35.00");
    expect(tx.title).toBe("Евроопт (10 EUR)");
  });

  it("fails when the rate for a foreign currency is missing", () => {
    expect(
      buildTransaction(result({ amount: "10", currency: "PLN" }), context()).ok,
    ).toBe(false);
  });

  it("takes the amount as is when the account currency has no ISO code", () => {
    const tx = ok(
      buildTransaction(
        result({ amount: "10", currency: "EUR" }),
        context({ currencyCodes: {} }),
      ),
    );
    expect(tx.amount).toBe("10.00");
  });

  it.each(["0", "-5", "", "abc"])("rejects amount %s", (amount) => {
    expect(buildTransaction(result({ amount }), context()).ok).toBe(false);
  });

  it("accepts a comma decimal separator", () => {
    expect(
      ok(buildTransaction(result({ amount: "7,30" }), context())).amount,
    ).toBe("7.30");
  });

  it("skips non-operations", () => {
    expect(
      buildTransaction(result({ is_transaction: false }), context()).ok,
    ).toBe(false);
  });
});

describe("learned categories", () => {
  const learned = (expense: Record<string, string>) =>
    context({ learnedCategories: { expense, income: {} } });

  it("takes the category last used for the same title over the model", () => {
    const tx = ok(
      buildTransaction(
        result({ merchant: "istari", category_id: "none" }),
        learned({ istari: "food" }),
      ),
    );
    expect(tx.categoryId).toBe("food");
  });

  it("wins over the model's own pick", () => {
    expect(
      ok(
        buildTransaction(
          result({ merchant: "Евроопт", category_id: "other" }),
          learned({ евроопт: "food" }),
        ),
      ).categoryId,
    ).toBe("food");
  });

  it("ignores a learned category that no longer exists", () => {
    expect(
      ok(
        buildTransaction(
          result({ merchant: "istari", category_id: "none" }),
          learned({ istari: "deleted" }),
        ),
      ).categoryId,
    ).toBe("other");
  });

  it("does not use expense history for income", () => {
    expect(
      ok(
        buildTransaction(
          result({ type: "income", merchant: "istari", category_id: "none" }),
          learned({ istari: "food" }),
        ),
      ).categoryId,
    ).toBe("salary");
  });

  it("normalizes case, spaces and the foreign amount suffix", () => {
    expect(normalizeTitle("  YM*istari   (12349 RUB) ")).toBe("ym*istari");
    expect(normalizeTitle("Shop  EVROOPT")).toBe("shop evroopt");
  });

  it("learns the most recent category per title", () => {
    expect(
      learnCategories([
        { title: "istari (100 RUB)", categoryId: "other", datetime: 1 },
        { title: "ISTARI", categoryId: "food", datetime: 2 },
        { title: "Бензин", categoryId: "car", datetime: 1 },
      ]),
    ).toEqual({ istari: "food", бензин: "car" });
  });
});
