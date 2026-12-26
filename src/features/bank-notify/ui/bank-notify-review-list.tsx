import { DateTime } from "luxon";
import { useState } from "react";

import { useAccountsStore } from "@entities/account";
import {
  createCategoryString,
  useExpenseCategoriesStore,
  useIncomeCategoriesStore,
} from "@entities/category";
import { useCurrenciesStore } from "@entities/currency";

import { BankNotifyReviewItem } from "@shared/api/bank-notify-api";
import { Button } from "@shared/ui/buttons";

import { useBankNotifyStore } from "../model/store";

const selectClass =
  "w-full rounded bg-base px-3 py-2 text-sm text-text outline-none";

const useAccountOptions = () => {
  const { accounts, order } = useAccountsStore();
  const {
    currencies: { currencies },
  } = useCurrenciesStore();
  return order
    .filter((id) => accounts[id])
    .map((id) => ({
      id,
      label: `${accounts[id].title} (${
        currencies[accounts[id].currencyId]?.symbol ?? ""
      })`,
    }));
};

const ReviewCard = ({ item }: { item: BankNotifyReviewItem }) => {
  const resolveReview = useBankNotifyStore((state) => state.resolveReview);
  const accountOptions = useAccountOptions();
  const { expenseCategories } = useExpenseCategoriesStore();
  const { incomeCategories } = useIncomeCategoriesStore();
  const outgoing = item.parsed.type === "expense";
  const categories = outgoing ? expenseCategories : incomeCategories;

  const [accountId, setAccountId] = useState(
    item.accountId ?? accountOptions[0]?.id ?? "",
  );
  const [mode, setMode] = useState<"choose" | "transfer" | "single">("choose");
  const [otherAccountId, setOtherAccountId] = useState(
    accountOptions.find((option) => option.id !== accountId)?.id ?? "",
  );
  const suggestCategory = useBankNotifyStore((state) => state.suggestCategory);
  const [suggested] = useState(() => suggestCategory(item));
  const [categoryId, setCategoryId] = useState(suggested);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const run = async (
    decision: Parameters<typeof resolveReview>[1],
  ): Promise<void> => {
    setBusy(true);
    setError(await resolveReview(item.id, decision));
    setBusy(false);
  };

  const sign = outgoing ? "−" : "+";
  const amount = `${sign}${item.parsed.amount} ${item.parsed.currency}`;

  return (
    <div className="rounded bg-surface0 p-3 flex flex-col gap-2 text-sm">
      <div className="flex justify-between gap-2">
        <span className={outgoing ? "text-red" : "text-green"}>{amount}</span>
        <span className="text-xs text-subtext0">
          {DateTime.fromMillis(item.postedAt).toFormat("dd.MM HH:mm")}
        </span>
      </div>
      <span className="text-xs text-subtext0">
        {item.parsed.merchant ||
          (outgoing ? "Перевод с карты" : "Поступление без отправителя")}
        {item.parsed.card_last4 ? ` · карта ••${item.parsed.card_last4}` : ""}
      </span>

      <label className="flex flex-col gap-1 text-xs text-subtext0">
        Счёт карты
        <select
          className={selectClass}
          value={accountId}
          onChange={(event) => setAccountId(event.target.value)}
        >
          {accountOptions.map((option) => (
            <option key={option.id} value={option.id}>
              {option.label}
            </option>
          ))}
        </select>
      </label>

      {mode === "choose" && (
        <div className="grid grid-cols-3 gap-2">
          <Button variant="outlined" onClick={() => setMode("transfer")}>
            Перевод себе
          </Button>
          <Button variant="outlined" onClick={() => setMode("single")}>
            {outgoing ? "Расход" : "Доход"}
          </Button>
          <Button
            variant="outlined"
            disabled={busy}
            onClick={() => run({ action: "skip" })}
          >
            Пропустить
          </Button>
        </div>
      )}

      {mode === "transfer" && (
        <>
          <label className="flex flex-col gap-1 text-xs text-subtext0">
            {outgoing ? "Куда ушли деньги" : "Откуда пришли деньги"}
            <select
              className={selectClass}
              value={otherAccountId}
              onChange={(event) => setOtherAccountId(event.target.value)}
            >
              {accountOptions
                .filter((option) => option.id !== accountId)
                .map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.label}
                  </option>
                ))}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outlined" onClick={() => setMode("choose")}>
              Назад
            </Button>
            <Button
              disabled={busy || !otherAccountId}
              onClick={() =>
                run({ action: "transfer", accountId, otherAccountId })
              }
            >
              Записать перевод
            </Button>
          </div>
        </>
      )}

      {mode === "single" && (
        <>
          <label className="flex flex-col gap-1 text-xs text-subtext0">
            Категория
            <select
              className={selectClass}
              value={categoryId}
              onChange={(event) => setCategoryId(event.target.value)}
            >
              {Object.keys(categories).map((id) => (
                <option key={id} value={id}>
                  {createCategoryString(categories, id)}
                </option>
              ))}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outlined" onClick={() => setMode("choose")}>
              Назад
            </Button>
            <Button
              disabled={busy || !categoryId}
              onClick={() => run({ action: "single", accountId, categoryId })}
            >
              {outgoing ? "Записать расход" : "Записать доход"}
            </Button>
          </div>
        </>
      )}

      {error && <span className="text-xs text-red">{error}</span>}
    </div>
  );
};

export const BankNotifyReviewList = () => {
  const review = useBankNotifyStore((state) => state.review);
  if (review.length === 0) return null;
  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-subtext0">
        Переводы, у которых видна только одна сторона: это может быть ваш счёт в
        другом банке или другой человек. Выберите, как записать.
      </p>
      {[...review]
        .sort((a, b) => b.postedAt - a.postedAt)
        .map((item) => (
          <ReviewCard key={item.id} item={item} />
        ))}
    </div>
  );
};
