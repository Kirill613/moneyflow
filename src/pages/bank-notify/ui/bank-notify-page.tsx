import { DateTime } from "luxon";
import { ReactNode, useEffect, useState } from "react";

import { Header } from "@widgets/header";

import {
  BankNotifyReviewList,
  useBankNotifyStore,
} from "@features/bank-notify";

import { useAccountsStore } from "@entities/account";
import {
  createCategoryString,
  useExpenseCategoriesStore,
  useIncomeCategoriesStore,
} from "@entities/category";
import { useCurrenciesStore } from "@entities/currency";

import {
  BankNotifyLogEntry,
  BankNotifySource,
  ParsedOperation,
  bankNotifyApi,
  isBankNotifySupported,
} from "@shared/api/bank-notify-api";
import { Button } from "@shared/ui/buttons";
import { Input } from "@shared/ui/inputs";
import { PageLayout } from "@shared/ui/layouts";
import { Toggle } from "@shared/ui/toggles";

const selectClass =
  "w-full rounded bg-surface0 px-3 py-2.5 text-sm text-text outline-none";

const Section = ({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) => (
  <section className="flex flex-col gap-3">
    <h2 className="text-sm font-medium text-subtext1">{title}</h2>
    {children}
  </section>
);

const SOURCE_LABELS: Record<BankNotifySource, string> = {
  push: "Push",
  sms: "SMS",
  both: "Оба",
};

const statusLabel: Record<BankNotifyLogEntry["status"], [string, string]> = {
  pending: ["ждёт", "text-yellow"],
  parsed: ["разобрано", "text-green"],
  skipped: ["не операция", "text-overlay1"],
  error: ["ошибка", "text-red"],
};

const describe = (
  parsed: ParsedOperation,
  categoryTitle: (id: string) => string,
) =>
  `${parsed.type === "expense" ? "−" : "+"}${parsed.amount} ${
    parsed.currency
  } · ${parsed.merchant || "без названия"}${
    parsed.card_last4 ? ` · ••${parsed.card_last4}` : ""
  } · ${categoryTitle(parsed.category_id)}`;

export const BankNotifyPage = () => {
  const {
    config,
    status,
    log,
    review,
    failures,
    saveConfig,
    refresh,
    syncCategories,
  } = useBankNotifyStore();
  const readsPush = config.source !== "sms";
  const readsSms = config.source !== "push";
  const { accounts, order } = useAccountsStore();
  const {
    currencies: { currencies },
  } = useCurrenciesStore();
  const { expenseCategories } = useExpenseCategoriesStore();
  const { incomeCategories } = useIncomeCategoriesStore();

  const [apiKey, setApiKey] = useState("");
  const supported = isBankNotifySupported();

  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 5000);
    return () => clearInterval(timer);
  }, [refresh]);

  const accountOptions = order
    .filter((id) => accounts[id])
    .map((id) => {
      const account = accounts[id];
      const symbol = currencies[account.currencyId]?.symbol ?? "";
      return { id, label: `${account.title} (${symbol})` };
    });

  const categoryTitle = (id: string) => {
    if (expenseCategories[id])
      return createCategoryString(expenseCategories, id);
    if (incomeCategories[id]) return createCategoryString(incomeCategories, id);
    return "категория по умолчанию";
  };

  const failureList = Object.values(failures);

  return (
    <PageLayout className="h-[100dvh] overflow-y-auto pb-10 text-text gap-6">
      <Header title="Уведомления банка" backButton />

      {!supported && (
        <p className="text-sm text-red">
          Работает только в Android-версии приложения.
        </p>
      )}

      <Section title="Состояние">
        <div className="flex items-center justify-between gap-4">
          <span className="text-sm">Автодобавление включено</span>
          <Toggle
            checked={config.enabled}
            onChange={async (enabled) => {
              await saveConfig({ enabled });
              if (enabled) await syncCategories();
            }}
          />
        </div>
        <div className="grid grid-cols-3 gap-2">
          {(["push", "sms", "both"] as const).map((source) => (
            <Button
              key={source}
              variant={config.source === source ? undefined : "outlined"}
              onClick={() => saveConfig({ source })}
            >
              {SOURCE_LABELS[source]}
            </Button>
          ))}
        </div>
        {config.source === "both" && (
          <p className="text-sm text-subtext1">
            Одна операция из push и SMS добавится один раз.
          </p>
        )}
        {readsPush && status && !status.hasAccess && (
          <Button onClick={() => bankNotifyApi.openAccessSettings()}>
            Выдать доступ к уведомлениям
          </Button>
        )}
        {readsPush && status?.hasAccess && (
          <p className="text-sm text-green">Доступ к уведомлениям выдан.</p>
        )}
        {readsSms && status && !status.hasSmsPermission && (
          <Button
            onClick={async () => {
              await bankNotifyApi.requestSmsPermission();
              await refresh();
            }}
          >
            Разрешить получение SMS
          </Button>
        )}
        {readsSms && status?.hasSmsPermission && (
          <p className="text-sm text-green">
            SMS от {config.smsSenders.join(", ")} читаются.
          </p>
        )}
        {status && status.pending > 0 && (
          <p className="text-sm text-yellow">
            Ждут разбора: {status.pending}. Повторю при следующем уведомлении
            или открытии приложения.
          </p>
        )}
        {failureList.length > 0 && (
          <div className="text-sm text-red flex flex-col gap-1">
            <span>Не добавлены ({failureList.length}):</span>
            {[...new Set(failureList)].map((reason) => (
              <span key={reason}>• {reason}</span>
            ))}
          </div>
        )}
      </Section>

      {review.length > 0 && (
        <Section title={`На проверку (${review.length})`}>
          <BankNotifyReviewList />
        </Section>
      )}

      <Section title="OpenAI">
        {config.apiKey ? (
          <p className="text-sm text-green">
            Ключ сохранён (…{config.apiKey.slice(-4)}).
          </p>
        ) : (
          <p className="text-xs text-subtext0">
            platform.openai.com → API keys. Карту к API не привязывай.
          </p>
        )}
        <Input
          label="API ключ"
          type="password"
          placeholder={config.apiKey ? "Новый ключ, чтобы заменить" : "sk-..."}
          value={apiKey}
          autoComplete="off"
          onChange={(event) => setApiKey(event.target.value)}
        />
        <Button
          disabled={!apiKey.trim()}
          onClick={async () => {
            await saveConfig({ apiKey: apiKey.trim() });
            setApiKey("");
          }}
        >
          Сохранить ключ
        </Button>
      </Section>

      <Section title="Счета">
        <label className="flex flex-col gap-2 text-sm">
          Счёт по умолчанию
          <select
            className={selectClass}
            value={config.defaultAccountId ?? ""}
            onChange={(event) =>
              saveConfig({ defaultAccountId: event.target.value || null })
            }
          >
            <option value="">— не выбран —</option>
            {accountOptions.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-2 text-sm">
          Счёт наличных (для снятия в банкомате)
          <select
            className={selectClass}
            value={config.cashAccountId ?? ""}
            onChange={(event) =>
              saveConfig({ cashAccountId: event.target.value || null })
            }
          >
            <option value="">— не выбран: снятие будет расходом —</option>
            {accountOptions.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
      </Section>

      <Section title="Категории, если модель не нашла подходящую">
        <label className="flex flex-col gap-2 text-sm">
          Расходы
          <select
            className={selectClass}
            value={config.defaultExpenseCategoryId ?? ""}
            onChange={(event) =>
              saveConfig({
                defaultExpenseCategoryId: event.target.value || null,
              })
            }
          >
            <option value="">— первая в списке —</option>
            {Object.keys(expenseCategories).map((id) => (
              <option key={id} value={id}>
                {createCategoryString(expenseCategories, id)}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-2 text-sm">
          Доходы
          <select
            className={selectClass}
            value={config.defaultIncomeCategoryId ?? ""}
            onChange={(event) =>
              saveConfig({
                defaultIncomeCategoryId: event.target.value || null,
              })
            }
          >
            <option value="">— первая в списке —</option>
            {Object.keys(incomeCategories).map((id) => (
              <option key={id} value={id}>
                {createCategoryString(incomeCategories, id)}
              </option>
            ))}
          </select>
        </label>
      </Section>

      <Section title="Журнал">
        {log.length === 0 && (
          <p className="text-xs text-subtext0">
            Пока пусто. Здесь появятся уведомления банка после выдачи доступа.
          </p>
        )}
        {log.slice(0, 30).map((entry) => {
          const [label, color] = statusLabel[entry.status];
          return (
            <div
              key={entry.id}
              className="rounded bg-surface0 p-3 text-xs flex flex-col gap-1"
            >
              <div className="flex justify-between gap-2">
                <span className="text-subtext0">
                  {DateTime.fromMillis(entry.postedAt).toFormat("dd.MM HH:mm")}
                </span>
                <span className={color}>{label}</span>
              </div>
              {entry.parsed?.is_transaction && (
                <span className="text-sm text-text">
                  {describe(entry.parsed, categoryTitle)}
                </span>
              )}
              <span className="text-subtext0 whitespace-pre-line">
                {[entry.title, entry.text].filter(Boolean).join("\n")}
              </span>
              {entry.message && (
                <span className="text-overlay1">{entry.message}</span>
              )}
            </div>
          );
        })}
        {log.length > 0 && (
          <Button
            variant="outlined"
            onClick={async () => {
              await bankNotifyApi.clearLog();
              await refresh();
            }}
          >
            Очистить журнал
          </Button>
        )}
      </Section>
    </PageLayout>
  );
};
