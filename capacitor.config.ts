import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.alhelm.studyplanner',
  appName: '4uLife',
  webDir: 'dist',
  plugins: {
    LocalNotifications: {
      smallIcon: 'ic_stat_4ulife',
      iconColor: '#2563EB',
    },
  },
};

export default config;
