import { Header } from "@widgets/header";

import { AppearanceSettingCardGroup } from "@features/appearance";
import { BackupSettingCardGroup } from "@features/backup";
import { BankNotifySettingCard } from "@features/bank-notify";
import { BinanceSettingCard } from "@features/binance";
import { CurrencyCodesSettingCard } from "@features/currency-codes";

import {
  AboutUsSettingCardGroup,
  CategoriesSettingCard,
  SettingCardGroup,
  StatisticsSettingCardGroup,
} from "@entities/settings";

import { PageLayout } from "@shared/ui/layouts";

export const SettingsPage = () => {
  return (
    <PageLayout hasHorizontalPaddings={false} className="gap-6">
      <Header title="Settings" className="px-5" />
      <main className="flex flex-col gap-6">
        <SettingCardGroup title="Management">
          <CategoriesSettingCard />
          <CurrencyCodesSettingCard />
          <BinanceSettingCard />
          <BankNotifySettingCard />
        </SettingCardGroup>
        <StatisticsSettingCardGroup />
        <BackupSettingCardGroup />
        <AppearanceSettingCardGroup />
        <AboutUsSettingCardGroup />
      </main>
    </PageLayout>
  );
};
