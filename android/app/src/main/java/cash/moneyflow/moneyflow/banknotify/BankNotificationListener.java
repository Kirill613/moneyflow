package cash.moneyflow.moneyflow.banknotify;

import android.app.Notification;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;

/**
 * Receives every posted notification once the user grants notification access,
 * keeps only those of the configured bank apps and hands them to the processor.
 * Nothing from other apps is stored.
 */
public class BankNotificationListener extends NotificationListenerService {

    @Override
    public void onListenerConnected() {
        // Leftovers from a time without network or credits.
        BankNotifyProcessor.trigger(getApplicationContext());
    }

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        try {
            handle(sbn);
        } catch (Exception ignored) {
            // A listener that throws gets unbound by the system; never let it.
        }
    }

    private void handle(StatusBarNotification sbn) {
        BankNotifyConfig config = BankNotifyConfig.load(getApplicationContext());
        if (!config.takesPush(sbn.getPackageName())) {
            return;
        }
        Notification notification = sbn.getNotification();
        if (notification == null) return;
        if ((notification.flags & Notification.FLAG_GROUP_SUMMARY) != 0) return;
        if ((notification.flags & Notification.FLAG_ONGOING_EVENT) != 0) return;

        Bundle extras = notification.extras;
        if (extras == null) return;
        String title = str(extras.getCharSequence(Notification.EXTRA_TITLE));
        String text = str(extras.getCharSequence(Notification.EXTRA_BIG_TEXT));
        if (text.isEmpty()) {
            text = str(extras.getCharSequence(Notification.EXTRA_TEXT));
        }
        CharSequence[] lines = extras.getCharSequenceArray(Notification.EXTRA_TEXT_LINES);
        if (text.isEmpty() && lines != null) {
            StringBuilder sb = new StringBuilder();
            for (CharSequence line : lines) {
                if (sb.length() > 0) sb.append('\n');
                sb.append(line);
            }
            text = sb.toString();
        }
        if (title.isEmpty() && text.isEmpty()) return;

        long postedAt = sbn.getPostTime() > 0 ? sbn.getPostTime() : System.currentTimeMillis();
        boolean added = BankNotifyStore.enqueue(
            getApplicationContext(),
            sbn.getPackageName(),
            BankNotifyMask.mask(title),
            BankNotifyMask.mask(text),
            postedAt
        );
        if (added) {
            BankNotifyProcessor.trigger(getApplicationContext());
        }
    }

    private static String str(CharSequence value) {
        return value == null ? "" : value.toString().trim();
    }
}
