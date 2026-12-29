import { DateTime } from "luxon";
import { create } from "zustand";

import { useAccountsStore } from "@entities/account";
import {
  createCategoryString,
  useExpenseCategoriesStore,
  useIncomeCategoriesStore,
} from "@entities/category";
import { useCurrenciesStore } from "@entities/currency";
import { useCurrencyConversionStore } from "@entities/currency-conversion";
import {
  useExpensesStore,
  useIncomesStore,
  useTransfersStore,
} from "@entities/transaction";

import {
  BankNotifyCategory,
  BankNotifyConfig,
  BankNotifyLogEntry,
  BankNotifyReviewItem,
  BankNotifyStatus,
  bankNotifyApi,
  defaultBankNotifyConfig,
  isBankNotifySupported,
} from "@shared/api/bank-notify-api";

import {
  BuiltTransaction,
  amountInAccount,
  buildTransaction,
  learnCategories,
  resolveCategoryId,
} from "../lib/build-transaction";
import {
  OperationPrint,
  dropDuplicates,
  printOf,
  prunePrints,
} from "../lib/dedupe";
import { PlanContext, PlannedTransfer, planResults } from "../lib/plan";

export type ReviewDecision =
  | { action: "transfer"; accountId: string; otherAccountId: string }
  | { action: "single"; accountId: string; categoryId: string }
  | { action: "skip" };

interface BankNotifyStoreState {
  config: BankNotifyConfig;
  loaded: boolean;
  status: BankNotifyStatus | null;
  log: BankNotifyLogEntry[];
  review: BankNotifyReviewItem[];
  // result id -> why it could not be added (kept until it is retried)
  failures: Record<string, string>;
  // some transfers wait for their pair; apply again after a while
  hasHeld: boolean;
  load(): Promise<void>;
  saveConfig(patch: Partial<BankNotifyConfig>): Promise<void>;
  syncCategories(): Promise<void>;
  refresh(): Promise<void>;
  applyResults(): Promise<number>;
  resolveReview(id: string, decision: ReviewDecision): Promise<string | null>;
  // category to preselect for a review item: learned for this title, else the model's
  suggestCategory(item: BankNotifyReviewItem): string;
}

const categoryList = (
  categories: Record<string, unknown>,
  format: (id: string) => string,
): BankNotifyCategory[] =>
  Object.keys(categories).map((id) => ({ id, title: format(id) }));

const buildContext = (config: BankNotifyConfig): PlanContext => {
  const { accounts, order } = useAccountsStore.getState();
  const { currencies } = useCurrenciesStore.getState().currencies;
  const { currencyCodes, rates } = useCurrencyConversionStore.getState();
  const { expenseCategories } = useExpenseCategoriesStore.getState();
  const { incomeCategories } = useIncomeCategoriesStore.getState();
  const { expenses } = useExpensesStore.getState();
  const { incomes } = useIncomesStore.getState();
  const toRecords = (
    records: Record<
      string,
      { title: string; categoryId: string; datetime: DateTime }
    >,
  ) =>
    Object.values(records).map((record) => ({
      title: record.title,
      categoryId: record.categoryId,
      datetime: record.datetime.toMillis(),
    }));
  return {
    config,
    learnedCategories: {
      expense: learnCategories(toRecords(expenses)),
      income: learnCategories(toRecords(incomes)),
    },
    accounts: Object.fromEntries(
      order
        .filter((id) => accounts[id])
        .map((id) => [id, { currencyId: accounts[id].currencyId }]),
    ),
    currencyCodes,
    currencyPrecision: Object.fromEntries(
      Object.values(currencies).map((c) => [c.id, c.precision]),
    ),
    bynPerUnit: rates?.bynPerUnit ?? { BYN: "1" },
    expenseCategoryIds: Object.keys(expenseCategories),
    incomeCategoryIds: Object.keys(incomeCategories),
    cashAccountId: config.cashAccountId,
  };
};

const createSingle = async (transaction: BuiltTransaction) => {
  const { type, datetime, ...rest } = transaction;
  const data = { ...rest, datetime: DateTime.fromMillis(datetime) };
  if (type === "expense") {
    await useExpensesStore.getState().createExpense(data);
  } else {
    await useIncomesStore.getState().createIncome(data);
  }
};

const createTransfer = async (transfer: PlannedTransfer) => {
  await useTransfersStore.getState().createTransfer({
    ...transfer,
    datetime: DateTime.fromMillis(transfer.datetime),
  });
};

// One apply at a time: the app start, resume and the native event can fire
// together and must not add the same operation twice.
let applying: Promise<number> | null = null;

export const useBankNotifyStore = create<BankNotifyStoreState>()(
  (set, get) => ({
    config: defaultBankNotifyConfig(),
    loaded: false,
    status: null,
    log: [],
    review: [],
    failures: {},
    hasHeld: false,

    async load() {
      const [config, review] = await Promise.all([
        bankNotifyApi.getConfig(),
        bankNotifyApi.getReview(),
      ]);
      set({ config, review, loaded: true });
    },

    async saveConfig(patch) {
      const config = { ...get().config, ...patch };
      await bankNotifyApi.setConfig(config);
      set({ config });
    },

    async syncCategories() {
      const { expenseCategories } = useExpenseCategoriesStore.getState();
      const { incomeCategories } = useIncomeCategoriesStore.getState();
      const next = {
        expenseCategories: categoryList(expenseCategories, (id) =>
          createCategoryString(expenseCategories, id),
        ),
        incomeCategories: categoryList(incomeCategories, (id) =>
          createCategoryString(incomeCategories, id),
        ),
      };
      const { config } = get();
      if (
        JSON.stringify(next.expenseCategories) !==
          JSON.stringify(config.expenseCategories) ||
        JSON.stringify(next.incomeCategories) !==
          JSON.stringify(config.incomeCategories)
      ) {
        await get().saveConfig(next);
      }
    },

    async refresh() {
      if (!isBankNotifySupported()) return;
      const [status, log] = await Promise.all([
        bankNotifyApi.getStatus(),
        bankNotifyApi.getLog(),
      ]);
      set({ status, log: [...log].reverse() });
    },

    applyResults() {
      if (!isBankNotifySupported()) return Promise.resolve(0);
      if (applying) return applying;
      applying = (async () => {
        try {
          const results = await bankNotifyApi.getResults();
          if (results.length === 0) {
            set({ hasHeld: false, failures: {} });
            return 0;
          }
          const applied = new Set(await bankNotifyApi.getAppliedIds());
          const now = Date.now();
          const unapplied = results.filter((result) => !applied.has(result.id));
          const prints = await bankNotifyApi.getPrints<OperationPrint>();
          const deduped = dropDuplicates(unapplied, prints);
          const plan = planResults(
            deduped.kept,
            buildContext(get().config),
            now,
          );

          const done = results
            .filter((result) => applied.has(result.id))
            .map((result) => result.id);
          // the second copy of an operation from the other source
          done.push(...deduped.duplicates);
          const handled = new Set<string>();
          const newlyApplied: string[] = [];
          const toReview: BankNotifyReviewItem[] = [];
          let added = 0;

          for (const action of plan.actions) {
            if (action.kind === "single") {
              await createSingle(action.transaction);
              added += 1;
            } else if (action.kind === "transfer") {
              await createTransfer(action.transfer);
              added += 1;
            } else {
              toReview.push(action.item);
            }
            newlyApplied.push(...action.ids);
            done.push(...action.ids);
            action.ids.forEach((id) => handled.add(id));
          }

          const nextPrints = prunePrints(
            [
              ...deduped.recent,
              ...deduped.kept
                .filter((result) => handled.has(result.id))
                .map(printOf),
            ],
            now,
          );
          if (JSON.stringify(nextPrints) !== JSON.stringify(prints)) {
            await bankNotifyApi.setPrints(nextPrints);
          }

          if (toReview.length > 0) {
            const known = new Set(get().review.map((item) => item.id));
            const review = [
              ...get().review,
              ...toReview.filter((item) => !known.has(item.id)),
            ];
            await bankNotifyApi.setReview(review);
            set({ review });
          }
          if (newlyApplied.length > 0) {
            await bankNotifyApi.addAppliedIds(newlyApplied);
          }
          if (done.length > 0) {
            await bankNotifyApi.ackResults(done);
          }
          set({ failures: plan.failures, hasHeld: plan.held.length > 0 });
          return added;
        } finally {
          applying = null;
        }
      })();
      return applying;
    },

    async resolveReview(id, decision) {
      const item = get().review.find((entry) => entry.id === id);
      if (!item) return null;
      const context = buildContext(get().config);

      if (decision.action === "transfer") {
        const { accountId, otherAccountId } = decision;
        if (accountId === otherAccountId) return "Выбери другой счёт";
        const own = amountInAccount(item.parsed, accountId, context);
        const other = amountInAccount(item.parsed, otherAccountId, context);
        if (!own.ok) return own.reason;
        if (!other.ok) return other.reason;
        const outgoing = item.parsed.type === "expense";
        await createTransfer({
          title: outgoing ? "Перевод на свой счёт" : "Перевод со своего счёта",
          fromAccount: outgoing
            ? { accountId, amount: own.amount }
            : { accountId: otherAccountId, amount: other.amount },
          toAccount: outgoing
            ? { accountId: otherAccountId, amount: other.amount }
            : { accountId, amount: own.amount },
          datetime: item.postedAt,
        });
      } else if (decision.action === "single") {
        const built = buildTransaction(
          {
            id: item.id,
            pkg: "",
            postedAt: item.postedAt,
            text: item.text,
            parsed: { ...item.parsed, category_id: decision.categoryId },
          },
          {
            ...context,
            // the category picked by hand wins over a learned one
            learnedCategories: undefined,
            config: {
              ...context.config,
              cardAccounts: {},
              defaultAccountId: decision.accountId,
            },
          },
        );
        if (!built.ok) return built.reason;
        await createSingle(built.transaction);
      }

      const review = get().review.filter((entry) => entry.id !== id);
      await bankNotifyApi.setReview(review);
      set({ review });
      return null;
    },

    suggestCategory(item) {
      return (
        resolveCategoryId(
          item.parsed.type,
          item.parsed.category_id,
          buildContext(get().config),
          item.parsed.merchant,
        ) ?? ""
      );
    },
  }),
);
