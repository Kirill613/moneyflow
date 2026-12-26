import { SettingCard } from "@entities/settings";

import { BellIcon, RightChevronIcon } from "@shared/ui/icons";
import { Link } from "@shared/ui/links";

export const BankNotifySettingCard = () => (
  <Link to="/bank-notify">
    <SettingCard
      title="Уведомления банка"
      description="Автодобавление операций из push или SMS Альфа-Банка"
      icon={<BellIcon size="md" />}
      rightAction={<RightChevronIcon size="sm" className="text-overlay1" />}
    />
  </Link>
);
