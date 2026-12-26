package cash.moneyflow.moneyflow.banknotify;

import android.content.ComponentName;
import android.content.Intent;
import android.os.Build;
import android.provider.Settings;
import android.service.notification.NotificationListenerService;

import androidx.core.app.NotificationManagerCompat;

import com.getcapacitor.JSArray;
import com.getcapacitor.PermissionState;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONArray;

/** Bridge for the web app: permission state, parsed results, the log and a test parse. */
@CapacitorPlugin(
    name = "BankNotify",
    permissions = { @Permission(strings = { android.Manifest.permission.RECEIVE_SMS }, alias = "sms") }
)
public class BankNotifyPlugin extends Plugin {
    private static volatile BankNotifyPlugin instance;

    @Override
    public void load() {
        instance = this;
    }

    @Override
    protected void handleOnDestroy() {
        if (instance == this) instance = null;
    }

    static void notifyResults() {
        BankNotifyPlugin plugin = instance;
        if (plugin != null) {
            plugin.notifyListeners("results", new JSObject());
        }
    }

    private boolean hasAccess() {
        return NotificationManagerCompat.getEnabledListenerPackages(getContext())
            .contains(getContext().getPackageName());
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("hasAccess", hasAccess());
        ret.put("hasSmsPermission", getPermissionState("sms") == PermissionState.GRANTED);
        ret.put("pending", BankNotifyStore.pendingCount(getContext()));
        ret.put("results", BankNotifyStore.results(getContext()).length());
        call.resolve(ret);
    }

    @PluginMethod
    public void requestSmsPermission(PluginCall call) {
        if (getPermissionState("sms") == PermissionState.GRANTED) {
            smsPermissionResult(call);
        } else {
            requestPermissionForAlias("sms", call, "smsPermissionResult");
        }
    }

    @PermissionCallback
    private void smsPermissionResult(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("granted", getPermissionState("sms") == PermissionState.GRANTED);
        call.resolve(ret);
    }

    @PluginMethod
    public void openAccessSettings(PluginCall call) {
        Intent intent = new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(intent);
        call.resolve();
    }

    @PluginMethod
    public void getResults(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("results", toJSArray(BankNotifyStore.results(getContext())));
        call.resolve(ret);
    }

    @PluginMethod
    public void ackResults(PluginCall call) {
        JSArray ids = call.getArray("ids");
        BankNotifyStore.ackResults(getContext(), BankNotifyStore.toSet(ids));
        call.resolve();
    }

    @PluginMethod
    public void getLog(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("log", toJSArray(BankNotifyStore.log(getContext())));
        call.resolve(ret);
    }

    @PluginMethod
    public void clearLog(PluginCall call) {
        BankNotifyStore.clearLog(getContext());
        call.resolve();
    }

    @PluginMethod
    public void processNow(PluginCall call) {
        // After an app update the system may leave the listener unbound.
        if (hasAccess() && Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            try {
                NotificationListenerService.requestRebind(
                    new ComponentName(getContext(), BankNotificationListener.class)
                );
            } catch (Exception ignored) {
            }
        }
        BankNotifyProcessor.trigger(getContext());
        call.resolve();
    }

    @PluginMethod
    public void testParse(PluginCall call) {
        String text = call.getString("text", "");
        if (text == null || text.trim().isEmpty()) {
            call.reject("Пустой текст");
            return;
        }
        BankNotifyProcessor.test(getContext(), text, (parsed, error) -> {
            if (error != null) {
                call.reject(error);
                return;
            }
            try {
                JSObject ret = new JSObject();
                ret.put("parsed", JSObject.fromJSONObject(parsed));
                call.resolve(ret);
            } catch (Exception e) {
                call.reject("Не удалось прочитать ответ");
            }
        });
    }

    private static JSArray toJSArray(JSONArray array) {
        try {
            return new JSArray(array.toString());
        } catch (Exception e) {
            return new JSArray();
        }
    }
}
