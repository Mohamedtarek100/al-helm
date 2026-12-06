package com.alhelm.studyplanner;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(DeviceBridgePlugin.class);
        registerPlugin(AlarmBridgePlugin.class);
        super.onCreate(savedInstanceState);
    }
}
