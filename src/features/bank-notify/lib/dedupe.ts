import type {
  BankNotifyResult,
  ParsedOperation,
} from "@shared/api/bank-notify-api";

import { normalizeAmount } from "./build-transaction";

// The bank sends one operation as a push and as an SMS a few seconds to a
// couple of minutes apart; their timestamps differ a bit.
export const DUPLICATE_WINDOW_MS = 5 * 60 * 1000;
// How long the print of a handled operation is kept to catch a late twin.
export const PRINT_TTL_MS = 24 * 60 * 60 * 1000;

export type OperationSource = "push" | "sms";

/** What identifies an operation regardless of where its text came from. */
export interface OperationPrint {
  source: OperationSource;
  key: string;
  postedAt: number;
  // already matched to its twin from the other source
  matched?: boolean;
}

export const sourceOf = (pkg: string): OperationSource =>
  pkg.startsWith("sms:") ? "sms" : "push";

export const printKey = (parsed: ParsedOperation) =>
  [
    parsed.type,
    normalizeAmount(parsed.amount)?.toFixed() ?? parsed.amount,
    parsed.currency.trim().toUpperCase(),
    parsed.card_last4 ?? "",
  ].join("|");

export const printOf = (result: BankNotifyResult): OperationPrint => ({
  source: sourceOf(result.pkg),
  key: printKey(result.parsed),
  postedAt: result.postedAt,
});

const twins = (a: OperationPrint, b: OperationPrint) =>
  a.key === b.key &&
  a.source !== b.source &&
  Math.abs(a.postedAt - b.postedAt) <= DUPLICATE_WINDOW_MS;

export interface DedupeResult {
  kept: BankNotifyResult[];
  // ids of results that repeat an operation already taken from the other source
  duplicates: string[];
  // `recent` with the prints that caught a twin marked as matched
  recent: OperationPrint[];
}

/**
 * Drops results that are the second copy of one operation: the same type,
 * amount, currency and card from the other source within
 * DUPLICATE_WINDOW_MS. Within one batch the SMS copy is kept, as it names
 * the shop and the amount in the card currency. Each copy cancels at most
 * one twin, so two equal purchases in a row both stay.
 */
export function dropDuplicates(
  results: BankNotifyResult[],
  recent: OperationPrint[],
): DedupeResult {
  const nextRecent = recent.map((print) => ({ ...print }));
  const duplicates: string[] = [];
  const candidates: BankNotifyResult[] = [];

  // Against operations handled earlier (applied, sent to review).
  for (const result of results) {
    const print = printOf(result);
    const twin = nextRecent.find(
      (other) => !other.matched && twins(print, other),
    );
    if (twin) {
      twin.matched = true;
      duplicates.push(result.id);
    } else {
      candidates.push(result);
    }
  }

  // Within the batch: SMS first, a push twin of a kept SMS is dropped.
  const ordered = [...candidates].sort(
    (a, b) =>
      (sourceOf(a.pkg) === "sms" ? 0 : 1) -
        (sourceOf(b.pkg) === "sms" ? 0 : 1) || a.postedAt - b.postedAt,
  );
  const kept: { result: BankNotifyResult; print: OperationPrint }[] = [];
  for (const result of ordered) {
    const print = printOf(result);
    const twin = kept.find(
      (other) => !other.print.matched && twins(print, other.print),
    );
    if (twin) {
      twin.print.matched = true;
      duplicates.push(result.id);
    } else {
      kept.push({ result, print });
    }
  }

  return {
    kept: kept
      .map((entry) => entry.result)
      .sort((a, b) => a.postedAt - b.postedAt),
    duplicates,
    recent: nextRecent,
  };
}

/** Prints still worth keeping, newest last. */
export const prunePrints = (prints: OperationPrint[], now: number) =>
  prints.filter((print) => now - print.postedAt <= PRINT_TTL_MS).slice(-300);
