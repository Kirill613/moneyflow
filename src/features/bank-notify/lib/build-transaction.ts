import { Decimal } from "decimal.js";

import { convertAmount } from "@entities/currency-conversion";

import {
  BankNotifyConfig,
  BankNotifyResult,
  NO_CATEGORY,
  ParsedOperation,
} from "@shared/api/bank-notify-api";

export interface BuildContext {
  config: Pick<
    BankNotifyConfig,
    | "cardAccounts"
    | "defaultAccountId"
    | "defaultExpenseCategoryId"
    | "defaultIncomeCategoryId"
  >;
  // account id -> its currency id
  accounts: Record<string, { currencyId: string }>;
  // currency id -> ISO code, as set on the "Currency codes" page
  currencyCodes: Record<string, string>;
  // currency id -> decimal places
  currencyPrecision: Record<string, number>;
  bynPerUnit: Record<string, string>;
  // category ids in display order; the first one is the last resort
  expenseCategoryIds: string[];
  incomeCategoryIds: string[];
  // normalized title -> category of the latest own record with that title,
  // so a category the user once picked for a shop sticks
  learnedCategories?: {
    expense: Record<string, string>;
    income: Record<string, string>;
  };
}

/**
 * Title key for matching records: case, extra spaces and the foreign amount
 * suffix added on import ("istari (12349 RUB)") do not matter.
 */
export const normalizeTitle = (title: string) =>
  title
    .replace(/\s*\([\d.,]+\s+[A-Z]{3}\)\s*$/, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

interface TitledRecord {
  title: string;
  categoryId: string;
  datetime: number;
}

/** Latest category per normalized title. */
export function learnCategories(
  records: TitledRecord[],
): Record<string, string> {
  const latest: Record<string, { categoryId: string; datetime: number }> = {};
  for (const record of records) {
    const key = normalizeTitle(record.title);
    if (!key) continue;
    const seen = latest[key];
    if (!seen || record.datetime >= seen.datetime) {
      latest[key] = {
        categoryId: record.categoryId,
        datetime: record.datetime,
      };
    }
  }
  return Object.fromEntries(
    Object.entries(latest).map(([key, value]) => [key, value.categoryId]),
  );
}

export interface BuiltTransaction {
  type: "expense" | "income";
  title: string;
  accountId: string;
  categoryId: string;
  amount: string;
  datetime: number;
}

export type BuildResult =
  | { ok: true; transaction: BuiltTransaction }
  | { ok: false; reason: string };

const normalizeCode = (code: string | null | undefined) =>
  (code ?? "").trim().toUpperCase();

export const normalizeAmount = (
  amount: string | null | undefined,
): Decimal | null => {
  if (!amount) return null;
  try {
    const value = new Decimal(amount.replace(",", ".").replace(/\s/g, ""));
    return value.isFinite() && value.gt(0) ? value : null;
  } catch {
    return null;
  }
};

export function resolveAccountId(
  cardLast4: string | null,
  context: BuildContext,
): string | null {
  const { cardAccounts, defaultAccountId } = context.config;
  const byCard = cardLast4 ? cardAccounts[cardLast4] : undefined;
  if (byCard && context.accounts[byCard]) return byCard;
  if (defaultAccountId && context.accounts[defaultAccountId]) {
    return defaultAccountId;
  }
  const ids = Object.keys(context.accounts);
  return ids.length === 1 ? ids[0] : null;
}

export function resolveCategoryId(
  type: "expense" | "income",
  suggested: string,
  context: BuildContext,
  merchant = "",
): string | null {
  const ids =
    type === "expense" ? context.expenseCategoryIds : context.incomeCategoryIds;
  const learned = context.learnedCategories?.[type][normalizeTitle(merchant)];
  if (learned && ids.includes(learned)) return learned;
  if (suggested !== NO_CATEGORY && ids.includes(suggested)) return suggested;
  const fallback =
    type === "expense"
      ? context.config.defaultExpenseCategoryId
      : context.config.defaultIncomeCategoryId;
  if (fallback && ids.includes(fallback)) return fallback;
  return ids[0] ?? null;
}

export type AmountResult =
  | { ok: true; amount: string; original: string | null }
  | { ok: false; reason: string };

/**
 * The operation amount in the currency of `accountId`, rounded to that
 * currency's precision. `original` is the foreign amount when it differs.
 */
export function amountInAccount(
  parsed: ParsedOperation,
  accountId: string,
  context: BuildContext,
): AmountResult {
  const amount = normalizeAmount(parsed.amount);
  if (!amount) return { ok: false, reason: "Нет суммы" };
  const account = context.accounts[accountId];
  if (!account) return { ok: false, reason: "Счёт не найден" };

  const accountCode = normalizeCode(context.currencyCodes[account.currencyId]);
  const precision = context.currencyPrecision[account.currencyId] ?? 2;
  const opCode = normalizeCode(parsed.currency);
  const round = (value: Decimal) =>
    value.toDecimalPlaces(precision).toFixed(precision);

  // Without a code on the account we cannot compare currencies; take as is.
  if (!accountCode || !opCode || opCode === accountCode) {
    return { ok: true, amount: round(amount), original: null };
  }

  const original = `${amount.toFixed()} ${opCode}`;
  const accountAmount = normalizeAmount(parsed.account_amount);
  if (accountAmount && normalizeCode(parsed.account_currency) === accountCode) {
    return { ok: true, amount: round(accountAmount), original };
  }
  const converted = convertAmount(
    amount.toString(),
    opCode,
    accountCode,
    context.bynPerUnit,
  );
  if (!converted) {
    return {
      ok: false,
      reason: `Нет курса ${opCode} → ${accountCode}, обнови курсы`,
    };
  }
  return { ok: true, amount: round(converted), original };
}

/**
 * Turns one parsed bank notification into an expense or income in the
 * currency of the account it lands on. When the bank reports a foreign
 * amount only, it is converted with the cached NBRB rates and the original
 * amount is kept in the title.
 */
export function buildTransaction(
  result: BankNotifyResult,
  context: BuildContext,
): BuildResult {
  const parsed = result.parsed;
  if (!parsed.is_transaction) return { ok: false, reason: "Не операция" };
  if (parsed.type !== "expense" && parsed.type !== "income") {
    return { ok: false, reason: "Неизвестный тип операции" };
  }

  const amount = normalizeAmount(parsed.amount);
  if (!amount) return { ok: false, reason: "Нет суммы" };

  const accountId = resolveAccountId(parsed.card_last4, context);
  if (!accountId) {
    return {
      ok: false,
      reason: "Не выбран счёт: укажи счёт по умолчанию или карту",
    };
  }

  const categoryId = resolveCategoryId(
    parsed.type,
    parsed.category_id,
    context,
    parsed.merchant,
  );
  if (!categoryId) return { ok: false, reason: "Нет ни одной категории" };

  const converted = amountInAccount(parsed, accountId, context);
  if (!converted.ok) return converted;
  const merchant = parsed.merchant.trim() || "Операция по карте";
  const title = converted.original
    ? `${merchant} (${converted.original})`
    : merchant;

  return {
    ok: true,
    transaction: {
      type: parsed.type,
      title,
      accountId,
      categoryId,
      amount: converted.amount,
      datetime: result.postedAt,
    },
  };
}
