package com.alhelm.studyplanner;

import android.app.Notification;
import android.app.PendingIntent;
import android.app.RemoteInput;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import android.provider.Settings;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
import android.text.TextUtils;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * Official Android NotificationListenerService bridge for 4uLife AI.
 *
 * When the user voluntarily enables Notification Access for 4uLife in Android Settings,
 * this service captures recent incoming notifications from WhatsApp, WhatsApp Business,
 * Facebook, Messenger, Gmail, Outlook, Telegram, and SMS in a bounded in-memory ring buffer
 * (never uploaded anywhere), AND preserves Android's official RemoteInput reply action so
 * 4uLife AI can genuinely read, summarize, and send direct replies on the user's command.
 */
public class NotificationBridgeService extends NotificationListenerService {

    public static class CapturedNotice {
        public String key;
        public String packageName;
        public String appLabel;
        public String sender;
        public String text;
        public long timestamp;
        public boolean canReply;
        public PendingIntent replyIntent;
        public RemoteInput[] remoteInputs;
        public String replyResultKey;
    }

    private static final int MAX_BUFFER = 64;
    private static final Map<String, CapturedNotice> BUFFER =
        Collections.synchronizedMap(new LinkedHashMap<String, CapturedNotice>(MAX_BUFFER + 4, 0.75f, false) {
            @Override
            protected boolean removeEldestEntry(Map.Entry<String, CapturedNotice> eldest) {
                return size() > MAX_BUFFER;
            }
        });

    private static final Map<String, String> APP_LABELS = new HashMap<>();
    static {
        APP_LABELS.put("com.whatsapp", "WhatsApp");
        APP_LABELS.put("com.whatsapp.w4b", "WhatsApp Business");
        APP_LABELS.put("com.facebook.orca", "Messenger");
        APP_LABELS.put("com.facebook.mlite", "Messenger Lite");
        APP_LABELS.put("com.facebook.katana", "Facebook");
        APP_LABELS.put("com.facebook.lite", "Facebook Lite");
        APP_LABELS.put("com.google.android.gm", "Gmail");
        APP_LABELS.put("com.microsoft.office.outlook", "Outlook");
        APP_LABELS.put("org.telegram.messenger", "Telegram");
        APP_LABELS.put("com.google.android.apps.messaging", "Messages");
        APP_LABELS.put("com.samsung.android.messaging", "Messages");
    }

    public static boolean isAccessGranted(Context context) {
        try {
            String enabled = Settings.Secure.getString(
                context.getContentResolver(),
                "enabled_notification_listeners"
            );
            if (TextUtils.isEmpty(enabled)) return false;
            ComponentName cn = new ComponentName(context, NotificationBridgeService.class);
            String flat = cn.flattenToString();
            String shortFlat = cn.flattenToShortString();
            return enabled.contains(flat)
                || enabled.contains(shortFlat)
                || enabled.contains(context.getPackageName());
        } catch (Exception ignored) {
            return false;
        }
    }

    @Override
    public void onListenerConnected() {
        super.onListenerConnected();
        try {
            StatusBarNotification[] active = getActiveNotifications();
            if (active != null) {
                for (StatusBarNotification sbn : active) {
                    captureStatusBarNotification(sbn);
                }
            }
        } catch (Exception ignored) {
        }
    }

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        if (sbn != null) {
            captureStatusBarNotification(sbn);
        }
    }

    private void captureStatusBarNotification(StatusBarNotification sbn) {
        try {
            String pkg = sbn.getPackageName();
            if (pkg == null || pkg.equals(getPackageName())) return;
            Notification n = sbn.getNotification();
            if (n == null || n.extras == null) return;
            // Ignore ongoing system bars / group summaries without text
            if ((n.flags & Notification.FLAG_GROUP_SUMMARY) != 0) return;

            Bundle extras = n.extras;
            CharSequence titleCs = extras.getCharSequence(Notification.EXTRA_TITLE);
            CharSequence textCs = extras.getCharSequence(Notification.EXTRA_BIG_TEXT);
            if (textCs == null || textCs.length() == 0) {
                textCs = extras.getCharSequence(Notification.EXTRA_TEXT);
            }
            String sender = titleCs != null ? titleCs.toString().trim() : "";
            String body = textCs != null ? textCs.toString().trim() : "";
            if (sender.isEmpty() && body.isEmpty()) return;

            String appLabel = APP_LABELS.containsKey(pkg) ? APP_LABELS.get(pkg) : resolveFriendlyName(pkg);

            CapturedNotice item = new CapturedNotice();
            item.key = sbn.getKey() + "_" + sbn.getPostTime();
            item.packageName = pkg;
            item.appLabel = appLabel;
            item.sender = sender.isEmpty() ? appLabel : sender;
            item.text = body;
            item.timestamp = sbn.getPostTime() > 0 ? sbn.getPostTime() : System.currentTimeMillis();
            item.canReply = false;

            if (n.actions != null) {
                for (Notification.Action act : n.actions) {
                    if (act == null || act.actionIntent == null) continue;
                    RemoteInput[] ris = act.getRemoteInputs();
                    if (ris != null && ris.length > 0 && ris[0] != null) {
                        item.canReply = true;
                        item.replyIntent = act.actionIntent;
                        item.remoteInputs = ris;
                        item.replyResultKey = ris[0].getResultKey();
                        break;
                    }
                }
            }

            synchronized (BUFFER) {
                BUFFER.remove(item.key);
                BUFFER.put(item.key, item);
            }
        } catch (Exception ignored) {
        }
    }

    private String resolveFriendlyName(String pkg) {
        try {
            CharSequence lbl = getPackageManager().getApplicationLabel(
                getPackageManager().getApplicationInfo(pkg, 0)
            );
            if (lbl != null && lbl.length() > 0) return lbl.toString();
        } catch (Exception ignored) {
        }
        return pkg;
    }

    public static JSArray getRecentAsJson(String appFilter, int limit) {
        String filter = appFilter != null ? appFilter.trim().toLowerCase(Locale.ROOT) : "";
        int max = Math.max(1, Math.min(40, limit));
        List<CapturedNotice> copy;
        synchronized (BUFFER) {
            copy = new ArrayList<>(BUFFER.values());
        }
        Collections.reverse(copy);

        JSArray out = new JSArray();
        int count = 0;
        for (CapturedNotice item : copy) {
            if (!filter.isEmpty() && !"all".equals(filter)) {
                String lbl = item.appLabel.toLowerCase(Locale.ROOT);
                String pkg = item.packageName.toLowerCase(Locale.ROOT);
                String snd = item.sender.toLowerCase(Locale.ROOT);
                if (!lbl.contains(filter) && !pkg.contains(filter) && !snd.contains(filter)) {
                    continue;
                }
            }
            JSObject obj = new JSObject();
            obj.put("key", item.key);
            obj.put("app", item.appLabel);
            obj.put("packageName", item.packageName);
            obj.put("sender", item.sender);
            obj.put("text", item.text);
            obj.put("timestamp", item.timestamp);
            obj.put("canReply", item.canReply);
            out.put(obj);
            count++;
            if (count >= max) break;
        }
        return out;
    }

    public static boolean sendDirectReply(Context context, String key, String replyText) throws Exception {
        if (TextUtils.isEmpty(key) || TextUtils.isEmpty(replyText)) {
            throw new IllegalArgumentException("Notification key and reply message are required.");
        }
        CapturedNotice target;
        synchronized (BUFFER) {
            target = BUFFER.get(key);
        }
        if (target == null) {
            throw new IllegalStateException("Notification not found or expired.");
        }
        if (!target.canReply || target.replyIntent == null || target.remoteInputs == null || target.replyResultKey == null) {
            throw new IllegalStateException("This notification does not support Android Direct Reply.");
        }
        Intent fillIn = new Intent();
        Bundle bundle = new Bundle();
        bundle.putCharSequence(target.replyResultKey, replyText);
        RemoteInput.addResultsToIntent(target.remoteInputs, fillIn, bundle);
        target.replyIntent.send(context, 0, fillIn);
        return true;
    }
}
