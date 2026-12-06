package com.alhelm.studyplanner;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.content.res.AssetFileDescriptor;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.MediaPlayer;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;
import androidx.core.app.NotificationCompat;

/**
 * Foreground ringing alarm service.
 * Plays a real looping alarm tone on AudioAttributes.USAGE_ALARM (even when notification
 * volume is muted), vibrates continuously, and posts a CATEGORY_ALARM full-screen intent
 * notification so the lockscreen wakes up with Stop & Snooze controls.
 */
public class AlarmRingService extends Service {
    public static final String CHANNEL_ID = "4ulife_alarm_ringing_v3";
    public static final int NOTIFICATION_ID = 44099;
    public static final String ACTION_START = "com.alhelm.studyplanner.ALARM_SERVICE_START";
    public static final String ACTION_STOP = "com.alhelm.studyplanner.ALARM_SERVICE_STOP";
    public static final String ACTION_SNOOZE = "com.alhelm.studyplanner.ALARM_SERVICE_SNOOZE";
    public static final String BROADCAST_DISMISSED = "com.alhelm.studyplanner.ALARM_RING_DISMISSED";

    private static final long AUTO_SILENCE_MS = 10 * 60 * 1000L; // 10 min safety ceiling

    private MediaPlayer mediaPlayer;
    private Vibrator vibrator;
    private AudioManager audioManager;
    private AudioFocusRequest audioFocusRequest;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable autoStopRunnable = this::stopAlarmAndSelf;

    private String currentId = "";
    private String currentLabel = "4uLife Alarm";
    private String currentTime = "";
    private String currentTone = "alarm";

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent != null ? intent.getAction() : ACTION_START;

        if (ACTION_STOP.equals(action)) {
            stopAlarmAndSelf();
            return START_NOT_STICKY;
        }

        if (ACTION_SNOOZE.equals(action)) {
            scheduleSnoozeFiveMinutes();
            stopAlarmAndSelf();
            return START_NOT_STICKY;
        }

        if (intent != null) {
            currentId = safeStr(intent.getStringExtra(AlarmStorage.EXTRA_ID), "alarm");
            currentLabel = safeStr(intent.getStringExtra(AlarmStorage.EXTRA_LABEL), "4uLife Alarm");
            currentTime = safeStr(intent.getStringExtra(AlarmStorage.EXTRA_TIME), "");
            currentTone = safeStr(intent.getStringExtra(AlarmStorage.EXTRA_TONE), "alarm");
        }

        ensureAlarmChannel();
        Notification notification = buildAlarmNotification();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
        } else {
            startForeground(NOTIFICATION_ID, notification);
        }

        startLoopingAlarmAudio(currentTone);
        startAlarmVibration();
        launchFullScreenUi();

        handler.removeCallbacks(autoStopRunnable);
        handler.postDelayed(autoStopRunnable, AUTO_SILENCE_MS);
        return START_NOT_STICKY;
    }

    private void ensureAlarmChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        NotificationChannel ch = new NotificationChannel(
            CHANNEL_ID,
            "4uLife Ringing Alarms",
            NotificationManager.IMPORTANCE_HIGH
        );
        ch.setDescription("Full-screen ringing alarm alerts from 4uLife");
        ch.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        ch.setBypassDnd(true);
        // MediaPlayer plays the looping alarm on USAGE_ALARM directly, so keep the
        // notification channel sound silent to avoid double-audio overlap.
        ch.setSound(null, null);
        ch.enableVibration(false);
        nm.createNotificationChannel(ch);
    }

    private Notification buildAlarmNotification() {
        int piFlags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;

        Intent fullIntent = new Intent(this, AlarmRingActivity.class);
        fullIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_NO_USER_ACTION | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        fullIntent.putExtra(AlarmStorage.EXTRA_ID, currentId);
        fullIntent.putExtra(AlarmStorage.EXTRA_LABEL, currentLabel);
        fullIntent.putExtra(AlarmStorage.EXTRA_TIME, currentTime);
        fullIntent.putExtra(AlarmStorage.EXTRA_TONE, currentTone);
        PendingIntent fullScreenPi = PendingIntent.getActivity(this, 44100, fullIntent, piFlags);

        Intent stopIntent = new Intent(this, AlarmRingService.class);
        stopIntent.setAction(ACTION_STOP);
        PendingIntent stopPi = PendingIntent.getService(this, 44101, stopIntent, piFlags);

        Intent snoozeIntent = new Intent(this, AlarmRingService.class);
        snoozeIntent.setAction(ACTION_SNOOZE);
        PendingIntent snoozePi = PendingIntent.getService(this, 44102, snoozeIntent, piFlags);

        String titleText = currentTime.isEmpty() ? currentLabel : (currentTime + " · " + currentLabel);
        return new NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(getResources().getIdentifier("ic_stat_4ulife", "drawable", getPackageName()) != 0
                ? getResources().getIdentifier("ic_stat_4ulife", "drawable", getPackageName())
                : getApplicationInfo().icon)
            .setContentTitle(titleText)
            .setContentText("منبه 4uLife يرن الآن — اضغط للإيقاف أو الغفوة")
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setOngoing(true)
            .setAutoCancel(false)
            .setFullScreenIntent(fullScreenPi, true)
            .setContentIntent(fullScreenPi)
            .addAction(0, "غفوة 5 د / Snooze", snoozePi)
            .addAction(0, "إيقاف / Stop", stopPi)
            .build();
    }

    private void launchFullScreenUi() {
        try {
            Intent ui = new Intent(this, AlarmRingActivity.class);
            ui.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            ui.putExtra(AlarmStorage.EXTRA_ID, currentId);
            ui.putExtra(AlarmStorage.EXTRA_LABEL, currentLabel);
            ui.putExtra(AlarmStorage.EXTRA_TIME, currentTime);
            ui.putExtra(AlarmStorage.EXTRA_TONE, currentTone);
            startActivity(ui);
        } catch (Exception ignored) {
            // On Android 14+ background activity launch restrictions, fullScreenIntent above handles wake-up.
        }
    }

    private void startLoopingAlarmAudio(String tone) {
        stopAudio();
        audioManager = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
        AudioAttributes attrs = new AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_ALARM)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build();

        if (audioManager != null) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                audioFocusRequest = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
                    .setAudioAttributes(attrs)
                    .build();
                audioManager.requestAudioFocus(audioFocusRequest);
            } else {
                audioManager.requestAudioFocus(null, AudioManager.STREAM_ALARM, AudioManager.AUDIOFOCUS_GAIN_TRANSIENT);
            }
        }

        try {
            mediaPlayer = new MediaPlayer();
            mediaPlayer.setAudioAttributes(attrs);
            int rawResId = resolveRawToneRes(tone);
            if (rawResId != 0) {
                AssetFileDescriptor afd = getResources().openRawResourceFd(rawResId);
                if (afd != null) {
                    mediaPlayer.setDataSource(afd.getFileDescriptor(), afd.getStartOffset(), afd.getLength());
                    afd.close();
                } else {
                    mediaPlayer.setDataSource(this, fallbackSystemAlarmUri());
                }
            } else {
                mediaPlayer.setDataSource(this, fallbackSystemAlarmUri());
            }
            mediaPlayer.setLooping(true);
            mediaPlayer.setVolume(1.0f, 1.0f);
            mediaPlayer.prepare();
            mediaPlayer.start();
        } catch (Exception primaryErr) {
            // Fallback to system default alarm ringtone so audio NEVER fails silently.
            try {
                stopAudio();
                mediaPlayer = new MediaPlayer();
                mediaPlayer.setAudioAttributes(attrs);
                mediaPlayer.setDataSource(this, fallbackSystemAlarmUri());
                mediaPlayer.setLooping(true);
                mediaPlayer.setVolume(1.0f, 1.0f);
                mediaPlayer.prepare();
                mediaPlayer.start();
            } catch (Exception ignored) {
            }
        }
    }

    private int resolveRawToneRes(String tone) {
        String rawName;
        if ("bell".equals(tone)) rawName = "ulife_bell";
        else if ("chime".equals(tone)) rawName = "ulife_chime";
        else if ("notification".equals(tone)) rawName = "ulife_notification";
        else rawName = "ulife_alarm";
        return getResources().getIdentifier(rawName, "raw", getPackageName());
    }

    private Uri fallbackSystemAlarmUri() {
        Uri uri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM);
        if (uri == null) uri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE);
        if (uri == null) uri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
        return uri;
    }

    private void startAlarmVibration() {
        stopVibration();
        long[] pattern = new long[] { 0, 750, 450, 750, 900 };
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                VibratorManager vm = (VibratorManager) getSystemService(Context.VIBRATOR_MANAGER_SERVICE);
                if (vm != null) vibrator = vm.getDefaultVibrator();
            } else {
                vibrator = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
            }
            if (vibrator == null || !vibrator.hasVibrator()) return;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                VibrationEffect effect = VibrationEffect.createWaveform(pattern, 0);
                AudioAttributes attrs = new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_ALARM)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .build();
                vibrator.vibrate(effect, attrs);
            } else {
                vibrator.vibrate(pattern, 0);
            }
        } catch (Exception ignored) {
        }
    }

    private void scheduleSnoozeFiveMinutes() {
        long snoozeAt = System.currentTimeMillis() + (5 * 60 * 1000L);
        java.util.Calendar cal = java.util.Calendar.getInstance();
        cal.setTimeInMillis(snoozeAt);
        String hhmm = String.format(java.util.Locale.US, "%02d:%02d",
            cal.get(java.util.Calendar.HOUR_OF_DAY), cal.get(java.util.Calendar.MINUTE));
        AlarmStorage.SavedAlarm snooze = new AlarmStorage.SavedAlarm();
        snooze.id = "snooze_" + currentId;
        snooze.label = currentLabel + " (+5m)";
        snooze.time = hhmm;
        snooze.tone = currentTone;
        snooze.triggerAtMillis = snoozeAt;
        snooze.repeatDaily = false;
        snooze.requestCode = AlarmStorage.requestCodeFor(snooze.id);
        AlarmStorage.upsertAndSchedule(this, snooze);
    }

    private void stopAudio() {
        if (mediaPlayer != null) {
            try {
                if (mediaPlayer.isPlaying()) mediaPlayer.stop();
            } catch (Exception ignored) {}
            try { mediaPlayer.release(); } catch (Exception ignored) {}
            mediaPlayer = null;
        }
        if (audioManager != null) {
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && audioFocusRequest != null) {
                    audioManager.abandonAudioFocusRequest(audioFocusRequest);
                    audioFocusRequest = null;
                }
            } catch (Exception ignored) {}
        }
    }

    private void stopVibration() {
        if (vibrator != null) {
            try { vibrator.cancel(); } catch (Exception ignored) {}
            vibrator = null;
        }
    }

    private void stopAlarmAndSelf() {
        handler.removeCallbacks(autoStopRunnable);
        stopAudio();
        stopVibration();
        try {
            Intent dismissed = new Intent(BROADCAST_DISMISSED);
            dismissed.setPackage(getPackageName());
            sendBroadcast(dismissed);
        } catch (Exception ignored) {}
        stopForeground(true);
        stopSelf();
    }

    @Override
    public void onDestroy() {
        handler.removeCallbacks(autoStopRunnable);
        stopAudio();
        stopVibration();
        super.onDestroy();
    }

    private static String safeStr(String value, String fallback) {
        return (value == null || value.trim().isEmpty()) ? fallback : value.trim();
    }
}
