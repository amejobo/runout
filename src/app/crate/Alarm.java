package app.crate;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import java.io.File;
import java.util.Calendar;
import org.json.JSONArray;
import org.json.JSONObject;

/** The alarm clock. The page sets the alarms, each with the songs it would play, so ringing never needs the page. */
public class Alarm extends BroadcastReceiver {
    static final String RING = "app.crate.RING", CHANNEL = "alarm";
    static final int NOTE = 2, SNOOZE = 10;

    private static File file(Context c) { return new File(c.getFilesDir(), "alarms.json"); }

    static synchronized String all(Context c) {
        try { return file(c).exists() ? Store.read(file(c)) : "[]"; } catch (Exception e) { return "[]"; }
    }

    static synchronized void set(Context c, String json) {
        try { new JSONArray(json); Store.put(file(c), json); } catch (Exception e) { android.util.Log.w("Runout", "alarms", e); }
        book(c);
    }

    /** When this alarm next rings, or 0. "days" counts from 0, Sunday; none means once. */
    static long next(JSONObject a, long now) {
        if (!a.optBoolean("on")) return 0;
        JSONArray days = a.optJSONArray("days");
        for (int i = 0; i < 8; i++) {
            Calendar t = Calendar.getInstance();
            t.setTimeInMillis(now);
            t.add(Calendar.DAY_OF_YEAR, i);
            t.set(Calendar.HOUR_OF_DAY, a.optInt("h")); t.set(Calendar.MINUTE, a.optInt("m")); t.set(Calendar.SECOND, 0); t.set(Calendar.MILLISECOND, 0);
            boolean day = days == null || days.length() == 0;
            for (int k = 0; !day && k < days.length(); k++) day = days.optInt(k) == t.get(Calendar.DAY_OF_WEEK) - 1;
            if (day && t.getTimeInMillis() > now) return t.getTimeInMillis();
        }
        return 0;
    }

    /** Asks Android to wake us for the next one: the first of all the alarms and a snooze. */
    static void book(Context c) {
        AlarmManager m = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        long now = System.currentTimeMillis(), at = 0; long id = 0;
        try {
            JSONArray l = new JSONArray(all(c));
            for (int i = 0; i < l.length(); i++) { long t = next(l.getJSONObject(i), now); if (t > 0 && (at == 0 || t < at)) { at = t; id = l.getJSONObject(i).optLong("id"); } }
        } catch (Exception e) { android.util.Log.w("Runout", "alarms", e); }
        long s = Store.prefs(c).getLong("snooze", 0);
        if (s > now - 60000 && (at == 0 || s < at)) { at = Math.max(s, now + 1000); id = Store.prefs(c).getLong("snoozed", 0); }
        PendingIntent p = PendingIntent.getBroadcast(c, 0, new Intent(c, Alarm.class).setAction(RING).putExtra("id", id), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        if (at == 0) { m.cancel(p); return; }
        m.setAlarmClock(new AlarmManager.AlarmClockInfo(at, screen(c)), p); // shows by the clock, and rings even when the phone is dozing
    }

    static void snooze(Context c, long id) {
        Store.prefs(c).edit().putLong("snooze", System.currentTimeMillis() + SNOOZE * 60000L).putLong("snoozed", id).apply();
        book(c);
    }

    @Override public void onReceive(Context c, Intent i) {
        if (!RING.equals(i.getAction())) { book(c); return; } // restarted, updated, or the clock was changed
        long id = i.getLongExtra("id", 0);
        Store.prefs(c).edit().remove("snooze").apply();
        Intent go = new Intent(c, Player.class).setAction("ring").putExtra("id", id);
        try { Context.class.getMethod("startForegroundService", Intent.class).invoke(c, go); } // arrived in Android 8, after this build's API level
        catch (Exception e) { android.util.Log.e("Runout", "ring", e); }
    }

    /** The alarm with this id. One that rings once is off from now on. */
    static synchronized JSONObject take(Context c, long id) {
        JSONObject got = new JSONObject();
        try {
            JSONArray l = new JSONArray(all(c));
            for (int i = 0; i < l.length(); i++) {
                JSONObject a = l.getJSONObject(i);
                if (a.optLong("id") != id) continue;
                got = new JSONObject(a.toString());
                if (a.optJSONArray("days") == null || a.optJSONArray("days").length() == 0) { a.put("on", false); Store.put(file(c), l.toString()); }
            }
        } catch (Exception e) { android.util.Log.w("Runout", "alarms", e); }
        book(c);
        return got;
    }

    static PendingIntent screen(Context c) {
        return PendingIntent.getActivity(c, 3, new Intent(c, Main.class).setAction("alarm").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /** Lights the screen with the clock on it, or shows this at the top if the phone is in use. */
    static void show(Context c, String title) {
        NotificationManager m = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        Notification.Builder n = new Notification.Builder(c);
        try {
            Class<?> k = Class.forName("android.app.NotificationChannel");
            Object ch = k.getConstructor(String.class, CharSequence.class, int.class).newInstance(CHANNEL, "Alarm clock", 4 /* high: drops down */);
            k.getMethod("setSound", android.net.Uri.class, android.media.AudioAttributes.class).invoke(ch, null, null); // the song is the sound
            k.getMethod("enableVibration", boolean.class).invoke(ch, true);
            NotificationManager.class.getMethod("createNotificationChannel", k).invoke(m, ch);
            Notification.Builder.class.getMethod("setChannelId", String.class).invoke(n, CHANNEL);
        } catch (Exception e) { android.util.Log.w("Runout", "channel", e); }
        n.setSmallIcon(R.drawable.small).setContentTitle("Alarm clock").setContentText(title).setCategory(Notification.CATEGORY_ALARM).setPriority(Notification.PRIORITY_MAX)
         .setVisibility(Notification.VISIBILITY_PUBLIC).setOngoing(true).setContentIntent(screen(c)).setFullScreenIntent(screen(c), true);
        button(c, n, "Stop", "ring-stop"); button(c, n, "Snooze", "ring-snooze");
        m.notify(NOTE, n.build());
    }

    private static void button(Context c, Notification.Builder n, String label, String a) {
        PendingIntent p = PendingIntent.getService(c, 0, new Intent(c, Player.class).setAction(a), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        n.addAction(new Notification.Action.Builder(android.graphics.drawable.Icon.createWithResource(c, R.drawable.pause), label, p).build());
    }

    static void hide(Context c) { ((NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE)).cancel(NOTE); }
}
