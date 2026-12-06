package com.alhelm.studyplanner;

import android.app.AlarmManager;
import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Capacitor plugin exposing real native Android AlarmManager.setAlarmClock +
 * Foreground USAGE_ALARM looping audio + Lockscreen AlarmRingActivity to 4uLife JS.
 */
@CapacitorPlugin(name = "AlarmBridge")
public class AlarmBridgePlugin extends Plugin {

    @PluginMethod
    public void scheduleAlarm(PluginCall call) {
        String id = call.getString("id", "").trim();
        if (id.isEmpty()) {
            call.reject("Alarm id is required");
            return;
        }
        String label = call.getString("label", "4uLife Alarm");
        String time = call.getString("time", "07:00");
        String tone = call.getString("tone", "alarm");
        long triggerAtMillis = call.getLong("triggerAtMillis", 0L);
        boolean repeatDaily = Boolean.TRUE.equals(call.getBoolean("repeatDaily", false));

        AlarmStorage.SavedAlarm alarm = new AlarmStorage.SavedAlarm();
        alarm.id = id;
        alarm.label = label;
        alarm.time = time;
        alarm.tone = tone;
        alarm.triggerAtMillis = triggerAtMillis;
        alarm.repeatDaily = repeatDaily;
        alarm.requestCode = AlarmStorage.requestCodeFor(id);

        AlarmStorage.upsertAndSchedule(getContext(), alarm);

        JSObject out = new JSObject();
        out.put("ok", true);
        out.put("id", id);
        out.put("triggerAtMillis", alarm.triggerAtMillis);
        out.put("exactAlarmGranted", canScheduleExactAlarms());
        call.resolve(out);
    }

    @PluginMethod
    public void cancelAlarm(PluginCall call) {
        String id = call.getString("id", "").trim();
        if (!id.isEmpty()) {
            AlarmStorage.removeAndCancel(getContext(), id);
        }
        JSObject out = new JSObject();
        out.put("ok", true);
        call.resolve(out);
    }

    @PluginMethod
    public void cancelAllAlarms(PluginCall call) {
        AlarmStorage.cancelAll(getContext());
        JSObject out = new JSObject();
        out.put("ok", true);
        call.resolve(out);
    }

    @PluginMethod
    public void triggerTestAlarm(PluginCall call) {
        String label = call.getString("label", "تجربة رنين منبه 4uLife");
        String tone = call.getString("tone", "alarm");
        int delaySeconds = Math.max(0, Math.min(30, call.getInt("delaySeconds", 0)));

        if (delaySeconds == 0) {
            Intent serviceIntent = new Intent(getContext(), AlarmRingService.class);
            serviceIntent.setAction(AlarmRingService.ACTION_START);
            serviceIntent.putExtra(AlarmStorage.EXTRA_ID, "test_now");
            serviceIntent.putExtra(AlarmStorage.EXTRA_LABEL, label);
            serviceIntent.putExtra(AlarmStorage.EXTRA_TIME, new java.text.SimpleDateFormat("HH:mm", java.util.Locale.US).format(new java.util.Date()));
            serviceIntent.putExtra(AlarmStorage.EXTRA_TONE, tone);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                getContext().startForegroundService(serviceIntent);
            } else {
                getContext().startService(serviceIntent);
            }
        } else {
            AlarmStorage.SavedAlarm test = new AlarmStorage.SavedAlarm();
            test.id = "test_delayed";
            test.label = label;
            test.time = new java.text.SimpleDateFormat("HH:mm", java.util.Locale.US).format(new java.util.Date(System.currentTimeMillis() + delaySeconds * 1000L));
            test.tone = tone;
            test.triggerAtMillis = System.currentTimeMillis() + (delaySeconds * 1000L);
            test.repeatDaily = false;
            test.requestCode = AlarmStorage.requestCodeFor(test.id);
            AlarmStorage.upsertAndSchedule(getContext(), test);
        }

        JSObject out = new JSObject();
        out.put("ok", true);
        out.put("delaySeconds", delaySeconds);
        call.resolve(out);
    }

    @PluginMethod
    public void stopRinging(PluginCall call) {
        Intent stopIntent = new Intent(getContext(), AlarmRingService.class);
        stopIntent.setAction(AlarmRingService.ACTION_STOP);
        try {
            getContext().startService(stopIntent);
        } catch (Exception ignored) {
        }
        JSObject out = new JSObject();
        out.put("ok", true);
        call.resolve(out);
    }

    @PluginMethod
    public void checkPermissions(PluginCall call) {
        JSObject out = new JSObject();
        out.put("exactAlarmGranted", canScheduleExactAlarms());
        out.put("fullScreenIntentGranted", canUseFullScreenIntent());
        out.put("sdkInt", Build.VERSION.SDK_INT);
        call.resolve(out);
    }

    @PluginMethod
    public void openExactAlarmSettings(PluginCall call) {
        try {
            Intent intent;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                intent = new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM);
                intent.setData(Uri.parse("package:" + getContext().getPackageName()));
            } else {
                intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                intent.setData(Uri.parse("package:" + getContext().getPackageName()));
            }
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            JSObject out = new JSObject();
            out.put("ok", true);
            call.resolve(out);
        } catch (Exception e) {
            JSObject out = new JSObject();
            out.put("ok", false);
            out.put("error", e.getMessage());
            call.resolve(out);
        }
    }

    @PluginMethod
    public void openFullScreenIntentSettings(PluginCall call) {
        try {
            Intent intent;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                intent = new Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT);
                intent.setData(Uri.parse("package:" + getContext().getPackageName()));
            } else {
                intent = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
                intent.putExtra(Settings.EXTRA_APP_PACKAGE, getContext().getPackageName());
            }
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            JSObject out = new JSObject();
            out.put("ok", true);
            call.resolve(out);
        } catch (Exception e) {
            JSObject out = new JSObject();
            out.put("ok", false);
            out.put("error", e.getMessage());
            call.resolve(out);
        }
    }

    private boolean canScheduleExactAlarms() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return true;
        AlarmManager am = (AlarmManager) getContext().getSystemService(Context.ALARM_SERVICE);
        return am != null && am.canScheduleExactAlarms();
    }

    private boolean canUseFullScreenIntent() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.UPSIDE_DOWN_CAKE) return true;
        NotificationManager nm = (NotificationManager) getContext().getSystemService(Context.NOTIFICATION_SERVICE);
        return nm != null && nm.canUseFullScreenIntent();
    }
}
