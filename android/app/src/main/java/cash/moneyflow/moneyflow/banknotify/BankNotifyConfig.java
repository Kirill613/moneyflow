package cash.moneyflow.moneyflow.banknotify;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * Settings written by the web app through Capacitor Preferences under the key
 * "bank-notify-config" (Capacitor keeps them in the "CapacitorStorage" shared
 * preferences file), read here so the service works while the app is closed.
 */
final class BankNotifyConfig {
    static final String PREFS = "CapacitorStorage";
    static final String KEY = "bank-notify-config";
    static final String DEFAULT_MODEL = "gpt-6-luna";
    static final String SOURCE_PUSH = "push";
    static final String SOURCE_SMS = "sms";
    static final String SOURCE_BOTH = "both";

    static final class Category {
        final String id;
        final String title;

        Category(String id, String title) {
            this.id = id;
            this.title = title;
        }
    }

    boolean enabled;
    String apiKey = "";
    String model = DEFAULT_MODEL;
    String source = SOURCE_PUSH;
    final Set<String> packages = new HashSet<>();
    // SMS sender names, compared case-insensitively
    final Set<String> smsSenders = new HashSet<>();
    final List<Category> expenseCategories = new ArrayList<>();
    final List<Category> incomeCategories = new ArrayList<>();

    static BankNotifyConfig load(Context context) {
        BankNotifyConfig config = new BankNotifyConfig();
        SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String raw = prefs.getString(KEY, null);
        if (raw == null) return config;
        try {
            JSONObject json = new JSONObject(raw);
            config.enabled = json.optBoolean("enabled", false);
            config.apiKey = json.optString("apiKey", "").trim();
            String model = json.optString("model", "").trim();
            // gpt-5-mini / gpt-5-nano were shut down on 2026-12-11.
            if (!model.isEmpty() && !model.startsWith("gpt-5-")) config.model = model;
            String source = json.optString("source");
            config.source = SOURCE_SMS.equals(source) || SOURCE_BOTH.equals(source) ? source : SOURCE_PUSH;
            JSONArray senders = json.optJSONArray("smsSenders");
            if (senders != null) {
                for (int i = 0; i < senders.length(); i++) {
                    String sender = senders.optString(i, "").trim().toLowerCase(java.util.Locale.ROOT);
                    if (!sender.isEmpty()) config.smsSenders.add(sender);
                }
            }
            JSONArray packages = json.optJSONArray("packages");
            if (packages != null) {
                for (int i = 0; i < packages.length(); i++) {
                    String pkg = packages.optString(i, "").trim();
                    if (!pkg.isEmpty()) config.packages.add(pkg);
                }
            }
            readCategories(json.optJSONArray("expenseCategories"), config.expenseCategories);
            readCategories(json.optJSONArray("incomeCategories"), config.incomeCategories);
        } catch (Exception ignored) {
            config.enabled = false;
        }
        return config;
    }

    boolean takesPush(String pkg) {
        return enabled && !SOURCE_SMS.equals(source) && packages.contains(pkg);
    }

    boolean takesSms(String sender) {
        return enabled && !SOURCE_PUSH.equals(source) && sender != null
            && smsSenders.contains(sender.trim().toLowerCase(java.util.Locale.ROOT));
    }

    boolean canProcess() {
        return enabled && !apiKey.isEmpty();
    }

    private static void readCategories(JSONArray array, List<Category> out) {
        if (array == null) return;
        for (int i = 0; i < array.length(); i++) {
            JSONObject item = array.optJSONObject(i);
            if (item == null) continue;
            String id = item.optString("id", "");
            String title = item.optString("title", "");
            if (!id.isEmpty()) out.add(new Category(id, title));
        }
    }
}
