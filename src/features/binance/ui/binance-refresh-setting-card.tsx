import { DateTime } from "luxon";
import { useEffect } from "react";

import { SettingCard } from "@entities/settings";

import { Button } from "@shared/ui/buttons";
import { CoinsIcon } from "@shared/ui/icons";

import { useBinanceStore } from "../model/store";

export const BinanceRefreshSettingCard = () => {
  const {
    hasCredentials,
    updatedAt,
    isLoading,
    error,
    loadCredentials,
    fetchHoldings,
  } = useBinanceStore();

  useEffect(() => {
    loadCredentials();
  }, [loadCredentials]);

  const description = !hasCredentials
    ? "Ключ не подключён"
    : error
    ? `Не удалось обновить: ${error}`
    : updatedAt
    ? `Балансы на ${DateTime.fromISO(updatedAt).toFormat("dd.MM HH:mm")}`
    : "Ещё не загружались";

  return (
    <SettingCard
      title="Balances (Binance)"
      description={description}
      icon={<CoinsIcon size="md" />}
      rightAction={
        <Button
          size="sm"
          variant="outlined"
          onClick={() => fetchHoldings()}
          disabled={!hasCredentials || isLoading}
        >
          {isLoading ? "Updating..." : "Update"}
        </Button>
      }
    />
  );
};
