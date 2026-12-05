import { SettingCard } from "@entities/settings";

import { CoinsIcon, RightChevronIcon } from "@shared/ui/icons";
import { Link } from "@shared/ui/links";

export const BinanceSettingCard = () => (
  <Link to="/binance">
    <SettingCard
      title="Binance"
      description="Ключ только на чтение для балансов"
      icon={<CoinsIcon size="md" />}
      rightAction={<RightChevronIcon size="sm" className="text-overlay1" />}
    />
  </Link>
);
