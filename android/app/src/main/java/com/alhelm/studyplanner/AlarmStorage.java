package com.alhelm.studyplanner;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Durable Android SharedPreferences store + AlarmManager.setAlarmClock scheduler
 * for real ringing 4uLife alarms (survives app kill, Doze mode, and device reboot).
 */
public final class AlarmStorage {
    private static final String PREFS = "4ulife_native_alarms_v1";
    private static final String KEY_LIST = "alarms_json";

    public static final String EXTRA_ID = "alarm_id";
    public static final String EXTRA_LABEL = "alarm_label";
    public static final String EXTRA_TIME = "alarm_time";
    public static final String EXTRA_TONE = "alarm_tone";
    public static final String EXTRA_REPEAT_DAILY = "alarm_repeat_daily";
    public static final String EXTRA_REQUEST_CODE = "alarm_req_code";

    public static class SavedAlarm {
        public String id;
        public String label;
        public String time;
        public String tone;
        public long triggerAtMillis;
        public boolean repeatDaily;
        public int requestCode;
    }

    private AlarmStorage() {}

    public static int requestCodeFor(String id) {
        int hash = 0;
        for (int i = 0; i < id.length(); i++) {
            hash = (hash * 31) + id.charAt(i);
        }
        return (Math.abs(hash) % 1_900_000_000) + 10_000;
    }

    public static List<SavedAlarm> loadAll(Context ctx) {
        List<SavedAlarm> out = new ArrayList<>();
        SharedPreferences prefs = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String raw = prefs.getString(KEY_LIST, "[]");
        try {
            JSONArray arr = new JSONArray(raw);
            for (int i = 0; i < arr.length(); i++) {
                JSONObject o = arr.optJSONObject(i);
                if (o == null) continue;
                SavedAlarm a = new SavedAlarm();
                a.id = o.optString("id", "");
                if (a.id.isEmpty()) continue;
                a.label = o.optString("label", "4uLife Alarm");
                a.time = o.optString("time", "07:00");
                a.tone = o.optString("tone", "alarm");
                a.triggerAtMillis = o.optLong("triggerAtMillis", 0L);
                a.repeatDaily = o.optBoolean("repeatDaily", false);
                a.requestCode = o.optInt("requestCode", requestCodeFor(a.id));
                out.add(a);
            }
        } catch (Exception ignored) {
        }
        return out;
    }

    public static void saveAll(Context ctx, List<SavedAlarm> alarms) {
        JSONArray arr = new JSONArray();
        for (SavedAlarm a : alarms) {
            try {
                JSONObject o = new JSONObject();
                o.put("id", a.id);
                o.put("label", a.label);
                o.put("time", a.time);
                o.put("tone", a.tone);
                o.put("triggerAtMillis", a.triggerAtMillis);
                o.put("repeatDaily", a.repeatDaily);
                o.put("requestCode", a.requestCode);
                arr.put(o);
            } catch (Exception ignored) {
            }
        }
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_LIST, arr.toString())
            .apply();
    }

    public static void upsertAndSchedule(Context ctx, SavedAlarm alarm) {
        List<SavedAlarm> list = loadAll(ctx);
        List<SavedAlarm> next = new ArrayList<>();
        for (SavedAlarm item : list) {
            if (!item.id.equals(alarm.id)) next.add(item);
        }
        next.add(alarm);
        saveAll(ctx, next);
        scheduleWithAlarmManager(ctx, alarm);
    }

    public static void removeAndCancel(Context ctx, String id) {
        List<SavedAlarm> list = loadAll(ctx);
        List<SavedAlarm> next = new ArrayList<>();
        int reqCode = requestCodeFor(id);
        for (SavedAlarm item : list) {
            if (item.id.equals(id)) {
                reqCode = item.requestCode;
            } else {
                next.add(item);
            }
        }
        saveAll(ctx, next);
        cancelWithAlarmManager(ctx, id, reqCode);
    }

    public static void cancelAll(Context ctx) {
        List<SavedAlarm> list = loadAll(ctx);
        for (SavedAlarm item : list) {
            cancelWithAlarmManager(ctx, item.id, item.requestCode);
        }
        saveAll(ctx, new ArrayList<>());
    }

    public static void scheduleWithAlarmManager(Context ctx, SavedAlarm alarm) {
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;

        long triggerAt = alarm.triggerAtMillis;
        long now = System.currentTimeMillis();
        if (triggerAt <= now) {
            if (alarm.repeatDaily) {
                triggerAt = nextDailyTriggerMillis(alarm.time, now);
                alarm.triggerAtMillis = triggerAt;
            } else {
                return;
            }
        }

        Intent fireIntent = new Intent(ctx, AlarmRingReceiver.class);
        fireIntent.setAction(AlarmRingReceiver.ACTION_FIRE_ALARM);
        fireIntent.putExtra(EXTRA_ID, alarm.id);
        fireIntent.putExtra(EXTRA_LABEL, alarm.label);
        fireIntent.putExtra(EXTRA_TIME, alarm.time);
        fireIntent.putExtra(EXTRA_TONE, alarm.tone);
        fireIntent.putExtra(EXTRA_REPEAT_DAILY, alarm.repeatDaily);
        fireIntent.putExtra(EXTRA_REQUEST_CODE, alarm.requestCode);

        int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        PendingIntent operation = PendingIntent.getBroadcast(ctx, alarm.requestCode, fireIntent, flags);

        Intent showAppIntent = new Intent(ctx, MainActivity.class);
        showAppIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent showIntent = PendingIntent.getActivity(ctx, alarm.requestCode + 1, showAppIntent, flags);

        boolean canExact = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || am.canScheduleExactAlarms();
        try {
            if (canExact) {
                AlarmManager.AlarmClockInfo info = new AlarmManager.AlarmClockInfo(triggerAt, showIntent);
                am.setAlarmClock(info, operation);
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, operation);
            } else {
                am.set(AlarmManager.RTC_WAKEUP, triggerAt, operation);
            }
        } catch (SecurityException se) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, operation);
            } else {
                am.set(AlarmManager.RTC_WAKEUP, triggerAt, operation);
            }
        }
    }

    public static void cancelWithAlarmManager(Context ctx, String id, int requestCode) {
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        Intent fireIntent = new Intent(ctx, AlarmRingReceiver.class);
        fireIntent.setAction(AlarmRingReceiver.ACTION_FIRE_ALARM);
        fireIntent.putExtra(EXTRA_ID, id);
        int flags = PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE;
        PendingIntent existing = PendingIntent.getBroadcast(ctx, requestCode, fireIntent, flags);
        if (existing != null) {
            am.cancel(existing);
            existing.cancel();
        }
    }

    public static long nextDailyTriggerMillis(String hhmm, long fromMillis) {
        int hours = 7;
        int minutes = 0;
        if (hhmm != null && hhmm.contains(":")) {
            String[] parts = hhmm.trim().split(":");
            try {
                hours = Integer.parseInt(parts[0]);
                minutes = Integer.parseInt(parts[1]);
            } catch (Exception ignored) {
            }
        }
        Calendar cal = Calendar.getInstance();
        cal.setTimeInMillis(fromMillis);
        cal.set(Calendar.HOUR_OF_DAY, Math.max(0, Math.min(23, hours)));
        cal.set(Calendar.MINUTE, Math.max(0, Math.min(59, minutes)));
        cal.set(Calendar.SECOND, 0);
        cal.set(Calendar.MILLISECOND, 0);
        if (cal.getTimeInMillis() <= fromMillis + 1500L) {
            cal.add(Calendar.DAY_OF_YEAR, 1);
        }
        return cal.getTimeInMillis();
    }

    public static void rescheduleAll(Context ctx) {
        List<SavedAlarm> all = loadAll(ctx);
        List<SavedAlarm> active = new ArrayList<>();
        long now = System.currentTimeMillis();
        for (SavedAlarm a : all) {
            if (a.repeatDaily) {
                if (a.triggerAtMillis <= now) {
                    a.triggerAtMillis = nextDailyTriggerMillis(a.time, now);
                }
                scheduleWithAlarmManager(ctx, a);
                active.add(a);
            } else if (a.triggerAtMillis > now) {
                scheduleWithAlarmManager(ctx, a);
                active.add(a);
            }
        }
        saveAll(ctx, active);
    }
}
