package com.alhelm.studyplanner;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * Restores all scheduled 4uLife native alarms after device reboot, app update,
 * or clock/timezone changes.
 */
public class AlarmBootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null || intent.getAction() == null) return;
        AlarmStorage.rescheduleAll(context);
    }
}
