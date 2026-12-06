package com.alhelm.studyplanner;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.net.Uri;
import android.os.BatteryManager;
import android.os.Build;
import android.os.Environment;
import android.os.StatFs;
import android.provider.AlarmClock;
import android.provider.ContactsContract;
import android.provider.MediaStore;
import android.provider.Settings;
import android.util.Base64;

import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.io.File;
import java.io.FileOutputStream;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;

@CapacitorPlugin(
    name = "DeviceBridge",
    permissions = {
        @Permission(alias = "contacts", strings = { Manifest.permission.READ_CONTACTS }),
        @Permission(alias = "phone", strings = { Manifest.permission.CALL_PHONE })
    }
)
public class DeviceBridgePlugin extends Plugin {

    @PluginMethod
    public void checkMobilePermissions(PluginCall call) {
        JSObject res = new JSObject();
        res.put("contacts", stateToString(getPermissionState("contacts")));
        res.put("phone", stateToString(getPermissionState("phone")));
        call.resolve(res);
    }

    @PluginMethod
    public void requestMobilePermissions(PluginCall call) {
        String target = call.getString("permission", "all");
        if ("contacts".equals(target)) {
            requestPermissionForAlias("contacts", call, "mobilePermsCallback");
        } else if ("phone".equals(target)) {
            requestPermissionForAlias("phone", call, "mobilePermsCallback");
        } else {
            requestPermissionForAliases(new String[] { "contacts", "phone" }, call, "mobilePermsCallback");
        }
    }

    @PermissionCallback
    private void mobilePermsCallback(PluginCall call) {
        checkMobilePermissions(call);
    }

    private String stateToString(PermissionState state) {
        if (state == PermissionState.GRANTED) return "granted";
        if (state == PermissionState.DENIED) return "denied";
        return "prompt";
    }

    @PluginMethod
    public void searchContacts(PluginCall call) {
        String query = call.getString("query", "").trim();
        if (ContextCompat.checkSelfPermission(getContext(), Manifest.permission.READ_CONTACTS)
            != PackageManager.PERMISSION_GRANTED) {
            JSObject out = new JSObject();
            out.put("ok", false);
            out.put("permissionRequired", "contacts");
            out.put("contacts", new JSArray());
            call.resolve(out);
            return;
        }

        JSArray results = new JSArray();
        Cursor cursor = null;
        try {
            String selection = null;
            String[] selectionArgs = null;
            if (!query.isEmpty()) {
                selection = ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME + " LIKE ? OR "
                    + ContactsContract.CommonDataKinds.Phone.NUMBER + " LIKE ?";
                String like = "%" + query + "%";
                selectionArgs = new String[] { like, like };
            }
            cursor = getContext().getContentResolver().query(
                ContactsContract.CommonDataKinds.Phone.CONTENT_URI,
                new String[] {
                    ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME,
                    ContactsContract.CommonDataKinds.Phone.NUMBER
                },
                selection,
                selectionArgs,
                ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME + " ASC"
            );
            int count = 0;
            if (cursor != null) {
                int nameIdx = cursor.getColumnIndex(ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME);
                int numIdx = cursor.getColumnIndex(ContactsContract.CommonDataKinds.Phone.NUMBER);
                while (cursor.moveToNext() && count < 12) {
                    String name = nameIdx >= 0 ? cursor.getString(nameIdx) : "";
                    String number = numIdx >= 0 ? cursor.getString(numIdx) : "";
                    if (number != null && !number.trim().isEmpty()) {
                        JSObject item = new JSObject();
                        item.put("name", name != null ? name : "");
                        item.put("number", number.trim());
                        results.put(item);
                        count++;
                    }
                }
            }
        } catch (Exception e) {
            call.reject("Failed to search contacts: " + e.getMessage());
            return;
        } finally {
            if (cursor != null) cursor.close();
        }

        JSObject out = new JSObject();
        out.put("ok", true);
        out.put("contacts", results);
        call.resolve(out);
    }

    @PluginMethod
    public void dialPhone(PluginCall call) {
        String phone = call.getString("phone", "").trim();
        boolean direct = Boolean.TRUE.equals(call.getBoolean("direct", false));
        if (phone.isEmpty()) {
            call.reject("Phone number is required.");
            return;
        }
        String sanitized = phone.replaceAll("[^0-9+*#]", "");
        boolean canDirectCall = direct && ContextCompat.checkSelfPermission(
            getContext(), Manifest.permission.CALL_PHONE) == PackageManager.PERMISSION_GRANTED;

        Intent intent = new Intent(canDirectCall ? Intent.ACTION_CALL : Intent.ACTION_DIAL);
        intent.setData(Uri.parse("tel:" + Uri.encode(sanitized)));
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            getContext().startActivity(intent);
            JSObject out = new JSObject();
            out.put("ok", true);
            out.put("mode", canDirectCall ? "direct_call" : "dialer");
            out.put("phone", sanitized);
            call.resolve(out);
        } catch (Exception e) {
            call.reject("Unable to open dialer: " + e.getMessage());
        }
    }

    @PluginMethod
    public void sendSms(PluginCall call) {
        String phone = call.getString("phone", "").trim();
        String body = call.getString("body", "");
        Intent intent = new Intent(Intent.ACTION_SENDTO);
        intent.setData(Uri.parse("smsto:" + Uri.encode(phone)));
        if (!body.isEmpty()) intent.putExtra("sms_body", body);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            getContext().startActivity(intent);
            JSObject out = new JSObject();
            out.put("ok", true);
            call.resolve(out);
        } catch (Exception e) {
            call.reject("Unable to open SMS app: " + e.getMessage());
        }
    }

    @PluginMethod
    public void sendWhatsapp(PluginCall call) {
        String phone = call.getString("phone", "").replaceAll("[^0-9]", "");
        String text = call.getString("text", "");
        try {
            String encoded = URLEncoder.encode(text, StandardCharsets.UTF_8.name());
            String url = phone.isEmpty()
                ? "https://wa.me/?text=" + encoded
                : "https://wa.me/" + phone + "?text=" + encoded;
            Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            JSObject out = new JSObject();
            out.put("ok", true);
            call.resolve(out);
        } catch (Exception e) {
            call.reject("Unable to open WhatsApp: " + e.getMessage());
        }
    }

    @PluginMethod
    public void openEmailApp(PluginCall call) {
        try {
            Intent intent = new Intent(Intent.ACTION_MAIN);
            intent.addCategory(Intent.CATEGORY_APP_EMAIL);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            JSObject out = new JSObject();
            out.put("ok", true);
            call.resolve(out);
        } catch (Exception firstErr) {
            try {
                Intent gmail = getContext().getPackageManager().getLaunchIntentForPackage("com.google.android.gm");
                if (gmail != null) {
                    gmail.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    getContext().startActivity(gmail);
                    JSObject out = new JSObject();
                    out.put("ok", true);
                    call.resolve(out);
                    return;
                }
            } catch (Exception ignored) {}
            call.reject("No email app found on this device.");
        }
    }

    @PluginMethod
    public void composeEmail(PluginCall call) {
        String to = call.getString("to", "").trim();
        String subject = call.getString("subject", "");
        String body = call.getString("body", "");
        try {
            StringBuilder uri = new StringBuilder("mailto:");
            uri.append(Uri.encode(to));
            boolean hasQuery = false;
            if (!subject.isEmpty()) {
                uri.append("?subject=").append(Uri.encode(subject));
                hasQuery = true;
            }
            if (!body.isEmpty()) {
                uri.append(hasQuery ? "&" : "?").append("body=").append(Uri.encode(body));
            }
            Intent intent = new Intent(Intent.ACTION_SENDTO, Uri.parse(uri.toString()));
            if (!to.isEmpty()) intent.putExtra(Intent.EXTRA_EMAIL, new String[] { to });
            if (!subject.isEmpty()) intent.putExtra(Intent.EXTRA_SUBJECT, subject);
            if (!body.isEmpty()) intent.putExtra(Intent.EXTRA_TEXT, body);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            JSObject out = new JSObject();
            out.put("ok", true);
            call.resolve(out);
        } catch (Exception e) {
            call.reject("Unable to compose email: " + e.getMessage());
        }
    }

    @PluginMethod
    public void setNativeAlarm(PluginCall call) {
        Integer hour = call.getInt("hour");
        Integer minute = call.getInt("minute");
        String message = call.getString("message", "4uLife Alarm");
        if (hour == null || minute == null) {
            call.reject("hour and minute are required.");
            return;
        }
        try {
            Intent intent = new Intent(AlarmClock.ACTION_SET_ALARM);
            intent.putExtra(AlarmClock.EXTRA_HOUR, hour);
            intent.putExtra(AlarmClock.EXTRA_MINUTES, minute);
            intent.putExtra(AlarmClock.EXTRA_MESSAGE, message);
            intent.putExtra(AlarmClock.EXTRA_SKIP_UI, false);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            JSObject out = new JSObject();
            out.put("ok", true);
            call.resolve(out);
        } catch (Exception e) {
            call.reject("Unable to set system alarm: " + e.getMessage());
        }
    }

    @PluginMethod
    public void openMobileApp(PluginCall call) {
        String app = call.getString("app", "").toLowerCase().trim();
        String query = call.getString("query", "").trim();
        Context ctx = getContext();
        try {
            Intent intent = null;
            switch (app) {
                case "gmail":
                case "email":
                case "mail":
                    intent = new Intent(Intent.ACTION_MAIN);
                    intent.addCategory(Intent.CATEGORY_APP_EMAIL);
                    break;
                case "whatsapp":
                    intent = ctx.getPackageManager().getLaunchIntentForPackage("com.whatsapp");
                    if (intent == null) intent = new Intent(Intent.ACTION_VIEW, Uri.parse("https://wa.me/"));
                    break;
                case "maps":
                    intent = new Intent(Intent.ACTION_VIEW, Uri.parse(
                        query.isEmpty() ? "geo:0,0" : "geo:0,0?q=" + Uri.encode(query)));
                    break;
                case "youtube":
                    intent = new Intent(Intent.ACTION_VIEW, Uri.parse(
                        query.isEmpty()
                            ? "https://www.youtube.com"
                            : "https://www.youtube.com/results?search_query=" + Uri.encode(query)));
                    break;
                case "chrome":
                case "browser":
                    intent = new Intent(Intent.ACTION_VIEW, Uri.parse(
                        query.isEmpty()
                            ? "https://www.google.com"
                            : "https://www.google.com/search?q=" + Uri.encode(query)));
                    break;
                case "camera":
                    intent = new Intent(MediaStore.INTENT_ACTION_STILL_IMAGE_CAMERA);
                    break;
                case "clock":
                case "alarm":
                    intent = new Intent(AlarmClock.ACTION_SHOW_ALARMS);
                    break;
                case "storage":
                case "cleaner":
                    intent = new Intent(Settings.ACTION_INTERNAL_STORAGE_SETTINGS);
                    break;
                case "settings":
                    intent = new Intent(Settings.ACTION_SETTINGS);
                    break;
                case "contacts":
                    intent = new Intent(Intent.ACTION_VIEW, ContactsContract.Contacts.CONTENT_URI);
                    break;
                default:
                    intent = new Intent(Intent.ACTION_VIEW, Uri.parse(
                        "https://www.google.com/search?q=" + Uri.encode(query.isEmpty() ? app : query)));
                    break;
            }
            if (intent == null) {
                call.reject("Could not resolve app: " + app);
                return;
            }
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            ctx.startActivity(intent);
            JSObject out = new JSObject();
            out.put("ok", true);
            out.put("app", app);
            call.resolve(out);
        } catch (Exception e) {
            call.reject("Unable to open " + app + ": " + e.getMessage());
        }
    }

    @PluginMethod
    public void openDeviceSettings(PluginCall call) {
        String section = call.getString("section", "general").toLowerCase().trim();
        Context ctx = getContext();
        Intent intent;
        switch (section) {
            case "storage":
            case "cleaner":
                intent = new Intent(Settings.ACTION_INTERNAL_STORAGE_SETTINGS);
                break;
            case "notifications":
                intent = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
                intent.putExtra(Settings.EXTRA_APP_PACKAGE, ctx.getPackageName());
                break;
            case "app":
            case "permissions":
                intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                intent.setData(Uri.fromParts("package", ctx.getPackageName(), null));
                break;
            case "wifi":
                intent = new Intent(Settings.ACTION_WIFI_SETTINGS);
                break;
            case "battery":
                intent = new Intent(Settings.ACTION_BATTERY_SAVER_SETTINGS);
                break;
            default:
                intent = new Intent(Settings.ACTION_SETTINGS);
                break;
        }
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            ctx.startActivity(intent);
            JSObject out = new JSObject();
            out.put("ok", true);
            out.put("section", section);
            call.resolve(out);
        } catch (Exception e) {
            call.reject("Unable to open settings: " + e.getMessage());
        }
    }

    @PluginMethod
    public void getDeviceStatus(PluginCall call) {
        Context ctx = getContext();
        JSObject out = new JSObject();
        try {
            StatFs stat = new StatFs(Environment.getDataDirectory().getPath());
            long totalBytes = stat.getTotalBytes();
            long freeBytes = stat.getAvailableBytes();
            int usedPercent = totalBytes > 0 ? (int) Math.round(((double) (totalBytes - freeBytes) / totalBytes) * 100.0) : 0;
            long cacheBytes = dirSize(ctx.getCacheDir()) + dirSize(ctx.getExternalCacheDir());

            int batteryPct = -1;
            boolean charging = false;
            Intent batIntent = ctx.registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
            if (batIntent != null) {
                int level = batIntent.getIntExtra(BatteryManager.EXTRA_LEVEL, -1);
                int scale = batIntent.getIntExtra(BatteryManager.EXTRA_SCALE, -1);
                int status = batIntent.getIntExtra(BatteryManager.EXTRA_STATUS, -1);
                if (level >= 0 && scale > 0) batteryPct = Math.round((level * 100f) / scale);
                charging = status == BatteryManager.BATTERY_STATUS_CHARGING
                    || status == BatteryManager.BATTERY_STATUS_FULL;
            }

            out.put("ok", true);
            out.put("platform", "android");
            out.put("deviceModel", Build.MANUFACTURER + " " + Build.MODEL);
            out.put("androidVersion", Build.VERSION.RELEASE);
            out.put("totalBytes", totalBytes);
            out.put("freeBytes", freeBytes);
            out.put("usedPercent", usedPercent);
            out.put("appCacheBytes", cacheBytes);
            out.put("batteryPercent", batteryPct);
            out.put("isCharging", charging);
            call.resolve(out);
        } catch (Exception e) {
            call.reject("Failed to read device status: " + e.getMessage());
        }
    }

    @PluginMethod
    public void clearAppCache(PluginCall call) {
        Context ctx = getContext();
        long before = dirSize(ctx.getCacheDir()) + dirSize(ctx.getExternalCacheDir());
        deleteChildren(ctx.getCacheDir());
        deleteChildren(ctx.getExternalCacheDir());
        long after = dirSize(ctx.getCacheDir()) + dirSize(ctx.getExternalCacheDir());
        long freed = Math.max(0L, before - after);
        JSObject out = new JSObject();
        out.put("ok", true);
        out.put("freedBytes", freed);
        out.put("remainingCacheBytes", after);
        call.resolve(out);
    }

    @PluginMethod
    public void openPdfBase64(PluginCall call) {
        String filename = call.getString("filename", "4ulife-document.pdf").replaceAll("[^a-zA-Z0-9._-]", "_");
        if (!filename.toLowerCase().endsWith(".pdf")) filename = filename + ".pdf";
        String base64 = call.getString("base64", "");
        boolean share = Boolean.TRUE.equals(call.getBoolean("share", false));
        if (base64.isEmpty()) {
            call.reject("PDF base64 data is required.");
            return;
        }
        Context ctx = getContext();
        try {
            byte[] pdfBytes = Base64.decode(base64, Base64.DEFAULT);
            File dir = new File(ctx.getCacheDir(), "pdfs");
            if (!dir.exists()) dir.mkdirs();
            File outFile = new File(dir, filename);
            try (FileOutputStream fos = new FileOutputStream(outFile)) {
                fos.write(pdfBytes);
            }
            Uri contentUri = FileProvider.getUriForFile(ctx, ctx.getPackageName() + ".fileprovider", outFile);
            Intent intent;
            if (share) {
                Intent send = new Intent(Intent.ACTION_SEND);
                send.setType("application/pdf");
                send.putExtra(Intent.EXTRA_STREAM, contentUri);
                send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                intent = Intent.createChooser(send, filename);
            } else {
                Intent view = new Intent(Intent.ACTION_VIEW);
                view.setDataAndType(contentUri, "application/pdf");
                view.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                intent = view;
            }
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            try {
                ctx.startActivity(intent);
            } catch (Exception noViewer) {
                Intent fallback = new Intent(Intent.ACTION_SEND);
                fallback.setType("application/pdf");
                fallback.putExtra(Intent.EXTRA_STREAM, contentUri);
                fallback.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                Intent chooser = Intent.createChooser(fallback, filename);
                chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                ctx.startActivity(chooser);
            }
            JSObject out = new JSObject();
            out.put("ok", true);
            out.put("path", outFile.getAbsolutePath());
            call.resolve(out);
        } catch (Exception e) {
            call.reject("Failed to open PDF natively: " + e.getMessage());
        }
    }

    private long dirSize(File dir) {
        if (dir == null || !dir.exists()) return 0L;
        long total = 0L;
        File[] files = dir.listFiles();
        if (files == null) return 0L;
        for (File f : files) {
            total += f.isDirectory() ? dirSize(f) : f.length();
        }
        return total;
    }

    private void deleteChildren(File dir) {
        if (dir == null || !dir.exists()) return;
        File[] files = dir.listFiles();
        if (files == null) return;
        for (File f : files) {
            if (f.isDirectory()) deleteChildren(f);
            try { f.delete(); } catch (Exception ignored) {}
        }
    }
}
