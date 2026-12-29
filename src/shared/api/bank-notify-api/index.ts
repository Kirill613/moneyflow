import {
  Capacitor,
  PluginListenerHandle,
  registerPlugin,
} from "@capacitor/core";
import { Preferences } from "@capacitor/preferences";

// The native side (android/.../banknotify) reads this same key from the
// "CapacitorStorage" shared preferences, so the listener works while the app
// is closed. It is never read by the backup exporter: the API key stays on
// this device only.
const CONFIG_KEY = "bank-notify-config";
const APPLIED_KEY = "bank-notify-applied";
const REVIEW_KEY = "bank-notify-review";
const PRINTS_KEY = "bank-notify-prints";
const APPLIED_LIMIT = 500;

export const ALFA_BANK_PACKAGE = "by.alfabank.insync3";
export const ALFA_BANK_SMS_SENDER = "Alfa-Bank";
export const DEFAULT_MODEL = "gpt-6-luna";
// Shut down by OpenAI on 2026-12-11; a saved one is replaced on load.
const RETIRED_MODELS = ["gpt-5-mini", "gpt-5-nano"];
export const NO_CATEGORY = "none";

export interface BankNotifyCategory {
  id: string;
  title: string;
}

export type BankNotifySource = "push" | "sms" | "both";

export interface BankNotifyConfig {
  enabled: boolean;
  apiKey: string;
  model: string;
  source: BankNotifySource;
  packages: string[];
  smsSenders: string[];
  // where cash withdrawals go, as a transfer from the card
  cashAccountId: string | null;
  // last 4 digits of a card -> account id
  cardAccounts: Record<string, string>;
  defaultAccountId: string | null;
  defaultExpenseCategoryId: string | null;
  defaultIncomeCategoryId: string | null;
  // copies of the category lists for the native side's prompt
  expenseCategories: BankNotifyCategory[];
  incomeCategories: BankNotifyCategory[];
}

export const defaultBankNotifyConfig = (): BankNotifyConfig => ({
  enabled: false,
  apiKey: "",
  model: DEFAULT_MODEL,
  source: "push",
  packages: [ALFA_BANK_PACKAGE],
  smsSenders: [ALFA_BANK_SMS_SENDER],
  cashAccountId: null,
  cardAccounts: {},
  defaultAccountId: null,
  defaultExpenseCategoryId: null,
  defaultIncomeCategoryId: null,
  expenseCategories: [],
  incomeCategories: [],
});

export type OperationKind =
  | "purchase"
  | "cash_withdrawal"
  | "transfer"
  | "other";

export interface ParsedOperation {
  is_transaction: boolean;
  type: "expense" | "income";
  // absent in results parsed before the field existed
  kind?: OperationKind;
  amount: string;
  currency: string;
  account_amount: string | null;
  account_currency: string | null;
  card_last4: string | null;
  merchant: string;
  category_id: string;
}

export interface BankNotifyResult {
  id: string;
  pkg: string;
  postedAt: number;
  text: string;
  parsed: ParsedOperation;
}

export type BankNotifyLogStatus = "pending" | "parsed" | "skipped" | "error";

export interface BankNotifyLogEntry {
  id: string;
  pkg: string;
  title: string;
  text: string;
  postedAt: number;
  status: BankNotifyLogStatus;
  message?: string;
  parsed?: ParsedOperation;
}

// A one-sided transfer the user decides on: own account elsewhere or not.
export interface BankNotifyReviewItem {
  id: string;
  postedAt: number;
  text: string;
  parsed: ParsedOperation;
  // the card's account and the amount in its currency, if known
  accountId: string | null;
  amount: string | null;
}

export interface BankNotifyStatus {
  hasAccess: boolean;
  hasSmsPermission: boolean;
  pending: number;
  results: number;
}

interface BankNotifyPlugin {
  getStatus(): Promise<BankNotifyStatus>;
  openAccessSettings(): Promise<void>;
  requestSmsPermission(): Promise<{ granted: boolean }>;
  getResults(): Promise<{ results: BankNotifyResult[] }>;
  ackResults(options: { ids: string[] }): Promise<void>;
  getLog(): Promise<{ log: BankNotifyLogEntry[] }>;
  clearLog(): Promise<void>;
  processNow(): Promise<void>;
  testParse(options: { text: string }): Promise<{ parsed: ParsedOperation }>;
  addListener(
    eventName: "results",
    listener: () => void,
  ): Promise<PluginListenerHandle> & PluginListenerHandle;
}

const BankNotify = registerPlugin<BankNotifyPlugin>("BankNotify");

// The plugin exists only in the Android build.
export const isBankNotifySupported = () =>
  Capacitor.getPlatform() === "android";

export const bankNotifyApi = {
  async getConfig(): Promise<BankNotifyConfig> {
    const { value } = await Preferences.get({ key: CONFIG_KEY });
    if (!value) return defaultBankNotifyConfig();
    try {
      const config: BankNotifyConfig = {
        ...defaultBankNotifyConfig(),
        ...JSON.parse(value),
      };
      if (RETIRED_MODELS.some((model) => config.model.startsWith(model))) {
        config.model = DEFAULT_MODEL;
      }
      return config;
    } catch {
      return defaultBankNotifyConfig();
    }
  },
  async setConfig(config: BankNotifyConfig) {
    await Preferences.set({ key: CONFIG_KEY, value: JSON.stringify(config) });
  },
  async getAppliedIds(): Promise<string[]> {
    const { value } = await Preferences.get({ key: APPLIED_KEY });
    if (!value) return [];
    try {
      return JSON.parse(value) as string[];
    } catch {
      return [];
    }
  },
  async addAppliedIds(ids: string[]) {
    const current = await this.getAppliedIds();
    const next = [...current, ...ids].slice(-APPLIED_LIMIT);
    await Preferences.set({ key: APPLIED_KEY, value: JSON.stringify(next) });
  },
  async getReview(): Promise<BankNotifyReviewItem[]> {
    const { value } = await Preferences.get({ key: REVIEW_KEY });
    if (!value) return [];
    try {
      return JSON.parse(value) as BankNotifyReviewItem[];
    } catch {
      return [];
    }
  },
  async setReview(items: BankNotifyReviewItem[]) {
    await Preferences.set({ key: REVIEW_KEY, value: JSON.stringify(items) });
  },
  // Prints of handled operations, to drop the same one from the other source.
  async getPrints<T>(): Promise<T[]> {
    const { value } = await Preferences.get({ key: PRINTS_KEY });
    if (!value) return [];
    try {
      return JSON.parse(value) as T[];
    } catch {
      return [];
    }
  },
  async setPrints<T>(prints: T[]) {
    await Preferences.set({ key: PRINTS_KEY, value: JSON.stringify(prints) });
  },
  getStatus: () => BankNotify.getStatus(),
  requestSmsPermission: async () =>
    (await BankNotify.requestSmsPermission()).granted,
  openAccessSettings: () => BankNotify.openAccessSettings(),
  getResults: async () => (await BankNotify.getResults()).results,
  ackResults: (ids: string[]) => BankNotify.ackResults({ ids }),
  getLog: async () => (await BankNotify.getLog()).log,
  clearLog: () => BankNotify.clearLog(),
  processNow: () => BankNotify.processNow(),
  testParse: async (text: string) =>
    (await BankNotify.testParse({ text })).parsed,
  onResults: (listener: () => void) =>
    BankNotify.addListener("results", listener),
};
