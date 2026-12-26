import {
  BankNotifyResult,
  BankNotifyReviewItem,
} from "@shared/api/bank-notify-api";

import {
  BuildContext,
  BuiltTransaction,
  amountInAccount,
  buildTransaction,
  normalizeAmount,
  resolveAccountId,
} from "./build-transaction";

// A transfer between own cards arrives as a debit and a credit a few seconds
// apart; one-sided transfers wait this long for their pair before review.
export const PAIR_WINDOW_MS = 10 * 60 * 1000;

export interface PlannedTransfer {
  title: string;
  fromAccount: { accountId: string; amount: string };
  toAccount: { accountId: string; amount: string };
  datetime: number;
}

export type PlannedAction =
  | { kind: "single"; ids: string[]; transaction: BuiltTransaction }
  | { kind: "transfer"; ids: string[]; transfer: PlannedTransfer }
  | { kind: "review"; ids: string[]; item: BankNotifyReviewItem };

export interface Plan {
  actions: PlannedAction[];
  // too fresh to decide: their pair may still come
  held: string[];
  // result id -> why it cannot be added yet
  failures: Record<string, string>;
}

export interface PlanContext extends BuildContext {
  cashAccountId: string | null;
}

const kindOf = (result: BankNotifyResult) => result.parsed.kind ?? "purchase";

const sameAmount = (a: BankNotifyResult, b: BankNotifyResult) => {
  const x = normalizeAmount(a.parsed.amount);
  const y = normalizeAmount(b.parsed.amount);
  return (
    x !== null &&
    y !== null &&
    x.equals(y) &&
    a.parsed.currency.trim().toUpperCase() ===
      b.parsed.currency.trim().toUpperCase()
  );
};

const reviewItem = (
  result: BankNotifyResult,
  context: PlanContext,
): BankNotifyReviewItem => {
  const accountId = resolveAccountId(result.parsed.card_last4, context);
  const amount = accountId
    ? amountInAccount(result.parsed, accountId, context)
    : null;
  return {
    id: result.id,
    postedAt: result.postedAt,
    text: result.text,
    parsed: result.parsed,
    accountId,
    amount: amount?.ok ? amount.amount : null,
  };
};

/**
 * Decides what each parsed operation becomes:
 * - a debit and a credit of the same amount on two own cards within
 *   PAIR_WINDOW_MS: one transfer between their accounts;
 * - a cash withdrawal: a transfer from the card to the cash account;
 * - any other transfer: held while its pair may still come, then review;
 * - everything else: an expense or income.
 */
export function planResults(
  results: BankNotifyResult[],
  context: PlanContext,
  now: number,
): Plan {
  const plan: Plan = { actions: [], held: [], failures: {} };
  const sorted = [...results].sort((a, b) => a.postedAt - b.postedAt);
  const used = new Set<string>();

  const single = (result: BankNotifyResult) => {
    const built = buildTransaction(result, context);
    if (built.ok) {
      plan.actions.push({
        kind: "single",
        ids: [result.id],
        transaction: built.transaction,
      });
    } else {
      plan.failures[result.id] = built.reason;
    }
  };

  for (const result of sorted) {
    if (used.has(result.id)) continue;
    used.add(result.id);
    const kind = kindOf(result);

    if (kind === "cash_withdrawal" && result.parsed.type === "expense") {
      const from = resolveAccountId(result.parsed.card_last4, context);
      const to = context.cashAccountId;
      if (!from || !to || from === to || !context.accounts[to]) {
        single(result);
        continue;
      }
      const fromAmount = amountInAccount(result.parsed, from, context);
      const toAmount = amountInAccount(result.parsed, to, context);
      if (!fromAmount.ok || !toAmount.ok) {
        plan.failures[result.id] = !fromAmount.ok
          ? fromAmount.reason
          : (toAmount as { reason: string }).reason;
        continue;
      }
      plan.actions.push({
        kind: "transfer",
        ids: [result.id],
        transfer: {
          title: "Снятие наличных",
          fromAccount: { accountId: from, amount: fromAmount.amount },
          toAccount: { accountId: to, amount: toAmount.amount },
          datetime: result.postedAt,
        },
      });
      continue;
    }

    if (kind !== "transfer") {
      single(result);
      continue;
    }

    const ownAccount = resolveAccountId(result.parsed.card_last4, context);
    const partner = sorted.find(
      (other) =>
        !used.has(other.id) &&
        other.parsed.is_transaction &&
        other.parsed.type !== result.parsed.type &&
        Math.abs(other.postedAt - result.postedAt) <= PAIR_WINDOW_MS &&
        sameAmount(result, other) &&
        (other.parsed.kind ?? "transfer") !== "purchase" &&
        resolveAccountId(other.parsed.card_last4, context) !== ownAccount,
    );

    if (partner && ownAccount) {
      const partnerAccount = resolveAccountId(
        partner.parsed.card_last4,
        context,
      );
      if (partnerAccount) {
        const debit = result.parsed.type === "expense" ? result : partner;
        const credit = debit === result ? partner : result;
        const fromId = debit === result ? ownAccount : partnerAccount;
        const toId = debit === result ? partnerAccount : ownAccount;
        const fromAmount = amountInAccount(debit.parsed, fromId, context);
        const toAmount = amountInAccount(credit.parsed, toId, context);
        if (fromAmount.ok && toAmount.ok) {
          used.add(partner.id);
          plan.actions.push({
            kind: "transfer",
            ids: [debit.id, credit.id],
            transfer: {
              title: "Перевод между своими картами",
              fromAccount: { accountId: fromId, amount: fromAmount.amount },
              toAccount: { accountId: toId, amount: toAmount.amount },
              datetime: Math.min(debit.postedAt, credit.postedAt),
            },
          });
          continue;
        }
      }
    }

    if (now - result.postedAt < PAIR_WINDOW_MS) {
      plan.held.push(result.id);
      continue;
    }
    plan.actions.push({
      kind: "review",
      ids: [result.id],
      item: reviewItem(result, context),
    });
  }

  return plan;
}
