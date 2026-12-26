import { BellIcon, RightChevronIcon } from "@shared/ui/icons";
import { Link } from "@shared/ui/links";

import { useBankNotifyStore } from "../model/store";

const plural = (n: number) => {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return "перевод";
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
    return "перевода";
  }
  return "переводов";
};

// Shown above the transaction list while one-sided transfers wait for a decision.
export const BankNotifyReviewBanner = () => {
  const count = useBankNotifyStore((state) => state.review.length);
  if (count === 0) return null;
  return (
    <Link to="/bank-notify">
      <div className="flex items-center gap-3 rounded bg-surface0 px-4 py-3 text-sm text-text active:bg-surface1">
        <BellIcon size="sm" className="text-yellow" />
        <span className="flex-1">
          На проверку: {count} {plural(count)} из уведомлений банка
        </span>
        <RightChevronIcon size="sm" className="text-overlay1" />
      </div>
    </Link>
  );
};
