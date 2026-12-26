package cash.moneyflow.moneyflow.banknotify;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HashSet;
import java.util.Set;

/**
 * Small persistent queues in the app's private storage:
 * - pending: bank notifications waiting for the LLM;
 * - results: parsed operations waiting for the web app to add them;
 * - log: the latest entries with their status, shown in the settings page;
 * - seen: ids of recent notifications, so a re-posted one is not counted twice.
 */
final class BankNotifyStore {
    private static final String PREFS = "bank_notify";
    private static final String PENDING = "pending";
    private static final String RESULTS = "results";
    private static final String LOG = "log";
    private static final String SEEN = "seen";
    private static final int LOG_LIMIT = 100;
    private static final int SEEN_LIMIT = 300;

    static final String STATUS_PENDING = "pending";
    static final String STATUS_PARSED = "parsed";
    static final String STATUS_SKIPPED = "skipped";
    static final String STATUS_ERROR = "error";

    private BankNotifyStore() {}

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private static JSONArray read(Context context, String key) {
        try {
            return new JSONArray(prefs(context).getString(key, "[]"));
        } catch (JSONException e) {
            return new JSONArray();
        }
    }

    private static void write(Context context, String key, JSONArray value) {
        prefs(context).edit().putString(key, value.toString()).apply();
    }

    static String idFor(String pkg, String title, String text) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-1");
            byte[] hash = md.digest((pkg + "\n" + title + "\n" + text).getBytes(StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder();
            for (int i = 0; i < 10; i++) sb.append(String.format("%02x", hash[i]));
            return sb.toString();
        } catch (Exception e) {
            return Long.toHexString((pkg + title + text).hashCode() & 0xffffffffL);
        }
    }

    /** Returns false when this exact notification was already taken. */
    static synchronized boolean enqueue(Context context, String pkg, String title, String text, long postedAt) {
        String id = idFor(pkg, title, text);
        JSONArray seen = read(context, SEEN);
        for (int i = 0; i < seen.length(); i++) {
            if (id.equals(seen.optString(i))) return false;
        }
        seen.put(id);
        write(context, SEEN, tail(seen, SEEN_LIMIT));

        try {
            JSONObject item = new JSONObject();
            item.put("id", id);
            item.put("pkg", pkg);
            item.put("title", title);
            item.put("text", text);
            item.put("postedAt", postedAt);
            item.put("attempts", 0);
            JSONArray pending = read(context, PENDING);
            pending.put(item);
            write(context, PENDING, pending);

            JSONObject log = new JSONObject();
            log.put("id", id);
            log.put("pkg", pkg);
            log.put("title", title);
            log.put("text", text);
            log.put("postedAt", postedAt);
            log.put("status", STATUS_PENDING);
            JSONArray logs = read(context, LOG);
            logs.put(log);
            write(context, LOG, tail(logs, LOG_LIMIT));
        } catch (JSONException ignored) {
            return false;
        }
        return true;
    }

    static synchronized JSONObject firstPending(Context context) {
        JSONArray pending = read(context, PENDING);
        return pending.length() == 0 ? null : pending.optJSONObject(0);
    }

    static synchronized int pendingCount(Context context) {
        return read(context, PENDING).length();
    }

    static synchronized void removePending(Context context, String id) {
        JSONArray pending = read(context, PENDING);
        JSONArray out = new JSONArray();
        for (int i = 0; i < pending.length(); i++) {
            JSONObject item = pending.optJSONObject(i);
            if (item != null && !id.equals(item.optString("id"))) out.put(item);
        }
        write(context, PENDING, out);
    }

    /** Counts a failed attempt; returns the new count. */
    static synchronized int bumpAttempts(Context context, String id) {
        JSONArray pending = read(context, PENDING);
        int attempts = 0;
        for (int i = 0; i < pending.length(); i++) {
            JSONObject item = pending.optJSONObject(i);
            if (item != null && id.equals(item.optString("id"))) {
                attempts = item.optInt("attempts", 0) + 1;
                try {
                    item.put("attempts", attempts);
                } catch (JSONException ignored) {
                }
            }
        }
        write(context, PENDING, pending);
        return attempts;
    }

    static synchronized void addResult(Context context, JSONObject result) {
        JSONArray results = read(context, RESULTS);
        results.put(result);
        write(context, RESULTS, results);
    }

    static synchronized JSONArray results(Context context) {
        return read(context, RESULTS);
    }

    static synchronized void ackResults(Context context, Set<String> ids) {
        JSONArray results = read(context, RESULTS);
        JSONArray out = new JSONArray();
        for (int i = 0; i < results.length(); i++) {
            JSONObject item = results.optJSONObject(i);
            if (item != null && !ids.contains(item.optString("id"))) out.put(item);
        }
        write(context, RESULTS, out);
    }

    static synchronized void updateLog(Context context, String id, String status, String message, JSONObject parsed) {
        JSONArray logs = read(context, LOG);
        for (int i = 0; i < logs.length(); i++) {
            JSONObject item = logs.optJSONObject(i);
            if (item != null && id.equals(item.optString("id"))) {
                try {
                    item.put("status", status);
                    if (message != null) item.put("message", message);
                    else item.remove("message");
                    if (parsed != null) item.put("parsed", parsed);
                } catch (JSONException ignored) {
                }
            }
        }
        write(context, LOG, logs);
    }

    static synchronized JSONArray log(Context context) {
        return read(context, LOG);
    }

    static synchronized void clearLog(Context context) {
        write(context, LOG, new JSONArray());
    }

    static Set<String> toSet(JSONArray array) {
        Set<String> set = new HashSet<>();
        if (array == null) return set;
        for (int i = 0; i < array.length(); i++) set.add(array.optString(i));
        return set;
    }

    private static JSONArray tail(JSONArray array, int limit) {
        if (array.length() <= limit) return array;
        JSONArray out = new JSONArray();
        for (int i = array.length() - limit; i < array.length(); i++) out.put(array.opt(i));
        return out;
    }
}
