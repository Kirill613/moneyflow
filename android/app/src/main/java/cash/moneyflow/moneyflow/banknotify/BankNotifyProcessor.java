package cash.moneyflow.moneyflow.banknotify;

import android.content.Context;

import org.json.JSONObject;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Works through the pending queue one notification at a time on a background
 * thread. On a network, key or credit problem it stops and leaves the rest
 * pending; the next bank notification or app start tries again.
 */
final class BankNotifyProcessor {
    private static final int MAX_BAD_ANSWERS = 3;
    private static final ExecutorService EXECUTOR = Executors.newSingleThreadExecutor();
    private static final AtomicBoolean SCHEDULED = new AtomicBoolean(false);

    private BankNotifyProcessor() {}

    static void trigger(Context context) {
        final Context app = context.getApplicationContext();
        if (!SCHEDULED.compareAndSet(false, true)) return;
        EXECUTOR.execute(() -> {
            SCHEDULED.set(false);
            run(app);
        });
    }

    private static void run(Context context) {
        boolean added = false;
        while (true) {
            BankNotifyConfig config = BankNotifyConfig.load(context);
            if (!config.canProcess()) break;
            JSONObject item = BankNotifyStore.firstPending(context);
            if (item == null) break;
            String id = item.optString("id");
            try {
                JSONObject parsed = BankNotifyParser.parse(
                    config,
                    item.optString("title"),
                    item.optString("text"),
                    item.optLong("postedAt")
                );
                if (parsed.optBoolean("is_transaction", false)) {
                    JSONObject result = new JSONObject();
                    result.put("id", id);
                    result.put("pkg", item.optString("pkg"));
                    result.put("postedAt", item.optLong("postedAt"));
                    result.put("text", item.optString("text"));
                    result.put("parsed", parsed);
                    BankNotifyStore.addResult(context, result);
                    BankNotifyStore.updateLog(context, id, BankNotifyStore.STATUS_PARSED, null, parsed);
                    added = true;
                } else {
                    BankNotifyStore.updateLog(context, id, BankNotifyStore.STATUS_SKIPPED, "Не операция", parsed);
                }
                BankNotifyStore.removePending(context, id);
            } catch (BankNotifyParser.RetryException e) {
                BankNotifyStore.updateLog(context, id, BankNotifyStore.STATUS_PENDING, e.getMessage(), null);
                break;
            } catch (BankNotifyParser.BadAnswerException e) {
                int attempts = BankNotifyStore.bumpAttempts(context, id);
                if (attempts >= MAX_BAD_ANSWERS) {
                    BankNotifyStore.removePending(context, id);
                    BankNotifyStore.updateLog(context, id, BankNotifyStore.STATUS_ERROR, e.getMessage(), null);
                } else {
                    BankNotifyStore.updateLog(context, id, BankNotifyStore.STATUS_PENDING, e.getMessage(), null);
                    break;
                }
            } catch (Exception e) {
                BankNotifyStore.removePending(context, id);
                BankNotifyStore.updateLog(context, id, BankNotifyStore.STATUS_ERROR, String.valueOf(e.getMessage()), null);
            }
        }
        if (added) {
            BankNotifyPlugin.notifyResults();
        }
    }

    /** Parses a pasted text right away without storing it; for the settings page. */
    static void test(Context context, String text, TestCallback callback) {
        final Context app = context.getApplicationContext();
        EXECUTOR.execute(() -> {
            BankNotifyConfig config = BankNotifyConfig.load(app);
            if (config.apiKey.isEmpty()) {
                callback.done(null, "Сначала сохрани ключ OpenAI");
                return;
            }
            try {
                callback.done(BankNotifyParser.parse(config, "", BankNotifyMask.mask(text), System.currentTimeMillis()), null);
            } catch (Exception e) {
                callback.done(null, e.getMessage());
            }
        });
    }

    interface TestCallback {
        void done(JSONObject parsed, String error);
    }
}
