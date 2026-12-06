package com.alhelm.studyplanner;

import android.app.KeyguardManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Bundle;
import android.view.Gravity;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import androidx.appcompat.app.AppCompatActivity;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/**
 * Full-screen lockscreen-waking native Android Alarm Ringing Activity.
 * Turns the screen on even when locked and gives large Stop & Snooze 5m buttons.
 */
public class AlarmRingActivity extends AppCompatActivity {
    private final BroadcastReceiver dismissedReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            finish();
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true);
            setTurnScreenOn(true);
            KeyguardManager km = (KeyguardManager) getSystemService(Context.KEYGUARD_SERVICE);
            if (km != null) {
                km.requestDismissKeyguard(this, null);
            }
        }
        getWindow().addFlags(
            WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
                | WindowManager.LayoutParams.FLAG_ALLOW_LOCK_WHILE_SCREEN_ON
                | WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED
                | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
        );

        String label = getIntent() != null ? getIntent().getStringExtra(AlarmStorage.EXTRA_LABEL) : null;
        String time = getIntent() != null ? getIntent().getStringExtra(AlarmStorage.EXTRA_TIME) : null;
        if (label == null || label.trim().isEmpty()) label = "منبه 4uLife";
        if (time == null || time.trim().isEmpty()) {
            time = new SimpleDateFormat("HH:mm", Locale.US).format(new Date());
        }

        float d = getResources().getDisplayMetrics().density;
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setGravity(Gravity.CENTER);
        root.setPadding((int) (28 * d), (int) (48 * d), (int) (28 * d), (int) (48 * d));
        GradientDrawable bg = new GradientDrawable(
            GradientDrawable.Orientation.TOP_BOTTOM,
            new int[] { Color.parseColor("#0B1120"), Color.parseColor("#1E1B4B"), Color.parseColor("#0F172A") }
        );
        root.setBackground(bg);

        TextView badge = new TextView(this);
        badge.setText("4uLife ALARM");
        badge.setTextColor(Color.parseColor("#93C5FD"));
        badge.setTextSize(13f);
        badge.setTypeface(Typeface.DEFAULT_BOLD);
        badge.setLetterSpacing(0.18f);
        badge.setGravity(Gravity.CENTER);
        root.addView(badge);

        TextView clockView = new TextView(this);
        clockView.setText(time);
        clockView.setTextColor(Color.WHITE);
        clockView.setTextSize(68f);
        clockView.setTypeface(Typeface.DEFAULT_BOLD);
        clockView.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams clockLp = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        clockLp.topMargin = (int) (18 * d);
        root.addView(clockView, clockLp);

        TextView labelView = new TextView(this);
        labelView.setText(label);
        labelView.setTextColor(Color.parseColor("#E2E8F0"));
        labelView.setTextSize(22f);
        labelView.setTypeface(Typeface.DEFAULT_BOLD);
        labelView.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams labelLp = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        labelLp.topMargin = (int) (12 * d);
        root.addView(labelView, labelLp);

        TextView subView = new TextView(this);
        subView.setText("المنبه يرن الآن · Alarm is ringing");
        subView.setTextColor(Color.parseColor("#94A3B8"));
        subView.setTextSize(14f);
        subView.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams subLp = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        subLp.topMargin = (int) (8 * d);
        subLp.bottomMargin = (int) (46 * d);
        root.addView(subView, subLp);

        Button stopBtn = buildPillButton("إيقاف المنبه  ·  Stop Alarm", "#EF4444", "#FFFFFF", d);
        stopBtn.setOnClickListener(v -> {
            Intent stop = new Intent(this, AlarmRingService.class);
            stop.setAction(AlarmRingService.ACTION_STOP);
            startService(stop);
            finish();
        });
        LinearLayout.LayoutParams btnLp = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, (int) (58 * d));
        btnLp.bottomMargin = (int) (14 * d);
        root.addView(stopBtn, btnLp);

        Button snoozeBtn = buildPillButton("غفوة 5 دقائق  ·  Snooze 5m", "#334155", "#F8FAFC", d);
        snoozeBtn.setOnClickListener(v -> {
            Intent snooze = new Intent(this, AlarmRingService.class);
            snooze.setAction(AlarmRingService.ACTION_SNOOZE);
            startService(snooze);
            finish();
        });
        LinearLayout.LayoutParams snoozeLp = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, (int) (54 * d));
        root.addView(snoozeBtn, snoozeLp);

        setContentView(root);

        IntentFilter filter = new IntentFilter(AlarmRingService.BROADCAST_DISMISSED);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            registerReceiver(dismissedReceiver, filter, Context.RECEIVER_NOT_EXPORTED);
        } else {
            registerReceiver(dismissedReceiver, filter);
        }
    }

    private Button buildPillButton(String text, String bgHex, String fgHex, float d) {
        Button btn = new Button(this);
        btn.setText(text);
        btn.setAllCaps(false);
        btn.setTextColor(Color.parseColor(fgHex));
        btn.setTextSize(17f);
        btn.setTypeface(Typeface.DEFAULT_BOLD);
        GradientDrawable shape = new GradientDrawable();
        shape.setColor(Color.parseColor(bgHex));
        shape.setCornerRadius(29 * d);
        btn.setBackground(shape);
        return btn;
    }

    @Override
    protected void onDestroy() {
        try {
            unregisterReceiver(dismissedReceiver);
        } catch (Exception ignored) {
        }
        super.onDestroy();
    }
}
