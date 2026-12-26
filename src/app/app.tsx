import { useEffect } from "react";
import {
  Navigate,
  RouterProvider,
  createBrowserRouter,
} from "react-router-dom";

import { AccountOverviewPage } from "@pages/account-overview";
import { BalancesPage } from "@pages/balances";
import { BankNotifyPage } from "@pages/bank-notify";
import { BinancePage } from "@pages/binance";
import { CategoriesPage } from "@pages/categories";
import { CreateAccountPage } from "@pages/create-account";
import { CreateCurrencyPage } from "@pages/create-currency";
import { CreateExpensePage } from "@pages/create-expense";
import { CreateExpenseCategoryPage } from "@pages/create-expense-category";
import { CreateIncomePage } from "@pages/create-income";
import { CreateIncomeCategoryPage } from "@pages/create-income-category";
import { CreateTransferPage } from "@pages/create-transfer";
import { CurrencyCodesPage } from "@pages/currency-codes";
import { CurrencyOverviewPage } from "@pages/currency-overview";
import { DebtsPage } from "@pages/debts";
import { ExpenseCategoryOverviewPage } from "@pages/expense-category-overview";
import { ExpenseOverviewPage } from "@pages/expense-overview";
import { IncomeCategoryOverviewPage } from "@pages/income-category-overview";
import { IncomeOverviewPage } from "@pages/income-overview";
import { RatesPage } from "@pages/rates";
import { RootPage } from "@pages/root";
import { RootLayoutPage } from "@pages/root-layout";
import { SettingsPage } from "@pages/settings";
import { StatisticsPage } from "@pages/statistics";
import { TextSizeSettingsPage } from "@pages/text-size-settings";
import { TransactionsPage } from "@pages/transactions";
import { TransferOverviewPage } from "@pages/transfer-overview";

import { useTextSize } from "@features/appearance";
import { BankNotifySync } from "@features/bank-notify";

import { BackButtonContextProvider } from "@shared/lib/back-button-context";
import { cancelAllNotifications } from "@shared/lib/notifications";

import { BinanceAccountSync } from "./binance-account-sync";
import { useLoadState } from "./hooks/use-load-state";

const router = createBrowserRouter([
  {
    element: <RootPage />,
    children: [
      {
        element: <RootLayoutPage />,
        children: [
          { path: "/transactions", element: <TransactionsPage /> },
          { path: "/statistics", element: <StatisticsPage /> },
          { path: "/balances", element: <BalancesPage /> },
          { path: "/rates", element: <RatesPage /> },
          { path: "/debts", element: <DebtsPage /> },
          {
            path: "/settings",
            element: <SettingsPage />,
          },
        ],
      },
      {
        path: "/",
        element: <Navigate to="/transactions" replace />,
      },
      {
        path: "/currencies/:id",
        element: <CurrencyOverviewPage />,
      },
      {
        path: "/currencies/create",
        element: <CreateCurrencyPage />,
      },
      {
        path: "/accounts/:id",
        element: <AccountOverviewPage />,
      },
      {
        path: "/accounts/create",
        element: <CreateAccountPage />,
      },
      {
        path: "/categories",
        element: <CategoriesPage />,
      },
      {
        path: "/expense-categories/create",
        element: <CreateExpenseCategoryPage />,
      },
      {
        path: "/expense-categories/:id",
        element: <ExpenseCategoryOverviewPage />,
      },
      {
        path: "/income-categories/create",
        element: <CreateIncomeCategoryPage />,
      },
      {
        path: "/income-categories/:id",
        element: <IncomeCategoryOverviewPage />,
      },
      {
        path: "/expenses/create",
        element: <CreateExpensePage />,
      },
      {
        path: "/expenses/:id",
        element: <ExpenseOverviewPage />,
      },
      {
        path: "/incomes/create",
        element: <CreateIncomePage />,
      },
      {
        path: "/incomes/:id",
        element: <IncomeOverviewPage />,
      },
      {
        path: "/transfers/create",
        element: <CreateTransferPage />,
      },
      {
        path: "/transfers/:id",
        element: <TransferOverviewPage />,
      },
      {
        path: "/text-size-settings",
        element: <TextSizeSettingsPage />,
      },
      {
        path: "/currency-codes",
        element: <CurrencyCodesPage />,
      },
      {
        path: "/binance",
        element: <BinancePage />,
      },
      {
        path: "/bank-notify",
        element: <BankNotifyPage />,
      },
    ],
  },
]);

export const App = () => {
  const loaded = useLoadState();

  // Daily reminders are turned off (their settings block was removed);
  // clear any that an older version already scheduled.
  useEffect(() => {
    cancelAllNotifications();
  }, []);
  useTextSize();

  if (!loaded) {
    // Rendering pages before the stores are hydrated crashes views that
    // join transactions with accounts/categories on a hard reload.
    return null;
  }

  return (
    <BackButtonContextProvider>
      <RouterProvider router={router} />
      <BinanceAccountSync />
      <BankNotifySync />
    </BackButtonContextProvider>
  );
};
