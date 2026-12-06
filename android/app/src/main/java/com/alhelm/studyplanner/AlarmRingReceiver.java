package com.alhelm.studyplanner;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.PowerManager;

/**
 * Receives exact AlarmManager.setAlarmClock triggers, acquires a brief WakeLock,
 * starts AlarmRingService to play looping USAGE_ALARM audio + full-screen UI,
 * and schedules the next day's occurrence for daily alarms.
 */
public class AlarmRingReceiver extends BroadcastReceiver {
    public static final String ACTION_FIRE_ALARM = "com.alhelm.studyplanner.FIRE_NATIVE_ALARM";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null) return;

        PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
        PowerManager.WakeLock wakeLock = null;
        if (pm != null) {
            wakeLock = pm.newWakeLock(
                PowerManager.PARTIAL_WAKE_LOCK | PowerManager.ACQUIRE_CAUSES_WAKEUP,
                "4ulife:AlarmReceiverWakeLock"
            );
            wakeLock.acquire(10_000L);
        }

        try {
            String id = intent.getStringExtra(AlarmStorage.EXTRA_ID);
            String label = intent.getStringExtra(AlarmStorage.EXTRA_LABEL);
            String time = intent.getStringExtra(AlarmStorage.EXTRA_TIME);
            String tone = intent.getStringExtra(AlarmStorage.EXTRA_TONE);
            boolean repeatDaily = intent.getBooleanExtra(AlarmStorage.EXTRA_REPEAT_DAILY, false);
            int requestCode = intent.getIntExtra(AlarmStorage.EXTRA_REQUEST_CODE, 0);

            Intent serviceIntent = new Intent(context, AlarmRingService.class);
            serviceIntent.setAction(AlarmRingService.ACTION_START);
            serviceIntent.putExtra(AlarmStorage.EXTRA_ID, id);
            serviceIntent.putExtra(AlarmStorage.EXTRA_LABEL, label);
            serviceIntent.putExtra(AlarmStorage.EXTRA_TIME, time);
            serviceIntent.putExtra(AlarmStorage.EXTRA_TONE, tone);

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(serviceIntent);
            } else {
                context.startService(serviceIntent);
            }

            // Re-schedule tomorrow automatically for daily repeating alarms, or remove fired one-offs.
            if (id != null && !id.isEmpty()) {
                if (repeatDaily) {
                    AlarmStorage.SavedAlarm nextDay = new AlarmStorage.SavedAlarm();
                    nextDay.id = id;
                    nextDay.label = label != null ? label : "4uLife Alarm";
                    nextDay.time = time != null ? time : "07:00";
                    nextDay.tone = tone != null ? tone : "alarm";
                    nextDay.repeatDaily = true;
                    nextDay.requestCode = requestCode != 0 ? requestCode : AlarmStorage.requestCodeFor(id);
                    nextDay.triggerAtMillis = AlarmStorage.nextDailyTriggerMillis(nextDay.time, System.currentTimeMillis() + 60_000L);
                    AlarmStorage.upsertAndSchedule(context, nextDay);
                } else {
                    AlarmStorage.removeAndCancel(context, id);
                }
            }
        } finally {
            if (wakeLock != null && wakeLock.isHeld()) {
                try { wakeLock.release(); } catch (Exception ignored) {}
            }
        }
    }
}
