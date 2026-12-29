package cash.moneyflow.moneyflow.banknotify;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.provider.Telephony;
import android.telephony.SmsMessage;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Takes incoming SMS from the configured bank senders when SMS is the chosen
 * source. Multi-part messages arrive as several parts of one broadcast and are
 * joined per sender. Messages from anyone else are not looked at.
 */
public class BankSmsReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context context, Intent intent) {
        if (!Telephony.Sms.Intents.SMS_RECEIVED_ACTION.equals(intent.getAction())) return;
        try {
            handle(context.getApplicationContext(), intent);
        } catch (Exception ignored) {
        }
    }

    private void handle(Context context, Intent intent) {
        BankNotifyConfig config = BankNotifyConfig.load(context);
        if (!config.enabled || BankNotifyConfig.SOURCE_PUSH.equals(config.source)) return;

        SmsMessage[] parts = Telephony.Sms.Intents.getMessagesFromIntent(intent);
        if (parts == null) return;

        Map<String, StringBuilder> bodies = new LinkedHashMap<>();
        Map<String, Long> times = new LinkedHashMap<>();
        for (SmsMessage part : parts) {
            if (part == null) continue;
            String sender = part.getDisplayOriginatingAddress();
            if (!config.takesSms(sender)) continue;
            StringBuilder body = bodies.get(sender);
            if (body == null) {
                body = new StringBuilder();
                bodies.put(sender, body);
                times.put(sender, part.getTimestampMillis());
            }
            body.append(part.getDisplayMessageBody());
        }

        boolean added = false;
        for (Map.Entry<String, StringBuilder> entry : bodies.entrySet()) {
            Long time = times.get(entry.getKey());
            long postedAt = time != null && time > 0 ? time : System.currentTimeMillis();
            added |= BankNotifyStore.enqueue(
                context,
                "sms:" + entry.getKey(),
                "",
                BankNotifyMask.mask(entry.getValue().toString().trim()),
                postedAt
            );
        }
        if (added) {
            BankNotifyProcessor.trigger(context);
        }
    }
}
