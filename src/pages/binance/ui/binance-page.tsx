import { FormEvent, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";

import { Header } from "@widgets/header";

import { useBinanceStore } from "@features/binance";

import { Button } from "@shared/ui/buttons";
import { Input } from "@shared/ui/inputs";
import { PageLayout } from "@shared/ui/layouts";

export const BinancePage = () => {
  const navigate = useNavigate();
  const {
    hasCredentials,
    isLoading,
    error,
    loadCredentials,
    saveCredentials,
    clearCredentials,
    fetchHoldings,
  } = useBinanceStore();
  const [apiKey, setApiKey] = useState("");
  const [apiSecret, setApiSecret] = useState("");
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    loadCredentials();
  }, [loadCredentials]);

  const onSave = async (event: FormEvent) => {
    event.preventDefault();
    await saveCredentials({ apiKey, apiSecret });
    setApiKey("");
    setApiSecret("");
    await fetchHoldings();
    setChecked(true);
  };

  const ok = checked && !isLoading && error === null;

  return (
    <PageLayout className="h-[100dvh] overflow-y-auto pb-6 text-text">
      <Header title="Binance" backButton />
      <div className="rounded bg-surface0 p-4 text-xs text-subtext0 flex flex-col gap-1.5">
        <span>
          1. Binance → Профиль → Управление API → Создать API (System
          generated).
        </span>
        <span>
          2. Оставь только «Enable Reading». Торговлю и вывод НЕ включай.
        </span>
        <span>3. Вставь API Key и Secret Key ниже.</span>
        <span>
          Ключ хранится только на этом устройстве и не попадает в бэкап.
        </span>
      </div>
      {hasCredentials && (
        <p className="text-sm text-green">Ключ сохранён на устройстве.</p>
      )}
      <form onSubmit={onSave} className="flex flex-col gap-4">
        <Input
          label="API Key"
          placeholder={
            hasCredentials ? "Новый ключ, чтобы заменить" : "API Key"
          }
          value={apiKey}
          autoComplete="off"
          onChange={(event) => setApiKey(event.target.value)}
        />
        <Input
          label="Secret Key"
          type="password"
          placeholder="Secret Key"
          value={apiSecret}
          autoComplete="off"
          onChange={(event) => setApiSecret(event.target.value)}
        />
        <Button
          type="submit"
          disabled={!apiKey.trim() || !apiSecret.trim() || isLoading}
        >
          {isLoading ? "Проверяю…" : "Сохранить и проверить"}
        </Button>
      </form>
      {checked && error && (
        <p className="text-sm text-red">Не получилось: {error}</p>
      )}
      {ok && (
        <div className="flex flex-col gap-2">
          <p className="text-sm text-green">Подключено — балансы загружены.</p>
          <Button variant="outlined" onClick={() => navigate("/rates")}>
            Посмотреть на вкладке «Курсы»
          </Button>
        </div>
      )}
      {hasCredentials && (
        <Button
          variant="outlined"
          className="mt-4"
          onClick={async () => {
            await clearCredentials();
            setChecked(false);
          }}
        >
          Отключить и удалить ключ
        </Button>
      )}
    </PageLayout>
  );
};
