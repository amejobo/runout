package app.crate;

import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.ContentUris;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.media.AudioAttributes;
import android.media.AudioManager;
import android.media.MediaMetadata;
import android.media.MediaPlayer;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.provider.MediaStore;
import java.io.File;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.json.JSONObject;

/** Plays the queue, with the page open or not. Everything here runs on the main thread. */
public class Player extends Service implements AudioManager.OnAudioFocusChangeListener {
    interface Task { void run(Player p); }

    private static final String CHANNEL = "playback";
    private static final long IDLE_MS = 10 * 60 * 1000;
    private static final Handler main = new Handler(Looper.getMainLooper());
    private static final List<Task> waiting = new ArrayList<Task>();
    private static Player self;

    static void run(final Context c, final Task t) {
        main.post(new Runnable() { @Override public void run() {
            if (self != null) { t.run(self); return; }
            waiting.add(t);
            try { c.startService(new Intent(c, Player.class)); }
            catch (IllegalStateException e) { waiting.clear(); } // app no longer in front
        }});
    }

    /** One queue entry, as the page sends it: {i:id, k:key, t:title, a:artist, l:album, c:cover} */
    private static final int NONE = 0, ALL = 1, ONE = 2;
    private JSONArray queue = new JSONArray();
    private int index = -1, repeat = NONE, resumeAt = 0, failures = 0;
    private MediaPlayer cur, next;
    private int nextIndex = -1;
    private boolean ready, nextReady, wantPlay, resumeOnFocus, counted, foreground;
    private long sleepAt = 0;
    // Crossfade: the song on its way out keeps playing in "old" while "cur" comes in.
    private int fade = 0, fadeLen; private boolean seam = true, even = false, chained, fading;
    private MediaPlayer old; private float oldVol; private long fadeAt;
    // Automix: the page works out where and how to mix; "m" on a queue entry is its plan for the entry after it.
    private long longest = Long.MAX_VALUE; // songs over this are never mixed
    private boolean auto = false, due; private JSONObject mix; private double ease;
    private MediaSession session;
    private AudioManager audio;
    private PowerManager.WakeLock awake; // held by us, not MediaPlayer, so it spans gapless changes
    private Bitmap art; private String artName = "";
    private final ExecutorService io = Executors.newSingleThreadExecutor();

    // ---- lifecycle

    @Override public IBinder onBind(Intent i) { return null; }

    @Override public void onCreate() {
        super.onCreate();
        audio = (AudioManager) getSystemService(AUDIO_SERVICE);
        awake = ((PowerManager) getSystemService(POWER_SERVICE)).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "crate:playback");
        awake.setReferenceCounted(false);
        channel();
        session = new MediaSession(this, "Runout");
        session.setFlags(MediaSession.FLAG_HANDLES_MEDIA_BUTTONS | MediaSession.FLAG_HANDLES_TRANSPORT_CONTROLS);
        session.setCallback(new MediaSession.Callback() {
            @Override public void onPlay() { play(); }
            @Override public void onPause() { pause(); }
            @Override public void onStop() { pause(); }
            @Override public void onSkipToNext() { skip(1); }
            @Override public void onSkipToPrevious() { back(); }
            @Override public void onSeekTo(long p) { seek((int) p); }
        });
        session.setSessionActivity(open());
        registerReceiver(noisy, new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY));
        fade = Store.prefs(this).getInt("fade", 0);
        seam = Store.prefs(this).getBoolean("seam", true);
        even = Store.prefs(this).getBoolean("even", false);
        auto = Store.prefs(this).getBoolean("auto", false);
        longest = Store.prefs(this).getInt("long", Integer.MAX_VALUE);
        sound = audio.generateAudioSessionId();
        try { tone(new JSONObject(Store.prefs(this).getString("tone", "{}"))); } catch (Exception e) { /* as songs are */ }
        restore();
        self = this;
        List<Task> t = new ArrayList<Task>(waiting);
        waiting.clear();
        for (Task x : t) x.run(this);
        push();
    }

    @Override public int onStartCommand(Intent i, int f, int id) {
        String a = i == null ? null : i.getAction();
        if (a != null && a.startsWith("ring")) ring(a, i.getLongExtra("id", 0)); else if ("toggle".equals(a)) toggle(); else if ("next".equals(a)) skip(1); else if ("prev".equals(a)) back();
        return START_NOT_STICKY;
    }

    @Override public void onTaskRemoved(Intent i) { if (!wantPlay) stopSelf(); }

    @Override public void onDestroy() {
        remember();
        self = null;
        main.removeCallbacks(tick); main.removeCallbacks(idle); main.removeCallbacks(ramp); main.removeCallbacks(begin); main.removeCallbacks(settle);
        unregisterReceiver(noisy);
        audio.abandonAudioFocus(this);
        if (ringing != null) { ringing = null; Alarm.hide(this); }
        hush(); drop();
        if (bands != null) bands.release();
        awake.release();
        session.release();
        io.shutdown();
        super.onDestroy();
    }

    private final BroadcastReceiver noisy = new BroadcastReceiver() {
        @Override public void onReceive(Context c, Intent i) { pause(); } // headphones unplugged
    };

    private final Runnable idle = new Runnable() { @Override public void run() {
        if (wantPlay) return;
        remember();
        stopForeground(true); foreground = false;
        if (Main.web == null) stopSelf();
    }};

    private final Runnable tick = new Runnable() { @Override public void run() {
        main.removeCallbacks(this);
        if (!wantPlay) return;
        if (sleepAt > 0 && System.currentTimeMillis() >= sleepAt) { sleepAt = 0; pause(); return; }
        if (ready && !counted) {
            int p = pos(), d = cur.getDuration();
            if (p > 30000 || (d > 0 && p > d / 2)) {
                counted = true;
                Store.logPlay(Player.this, item(index).optString("k"));
                Main.js("app.played()");
            }
        }
        if (ready && next != null && nextReady && !chained && !fading) {
            JSONObject m = plan();
            if (m != null && pos() < m.optInt("at") + 400) {
                int wait = (int) ((m.optInt("at") - pos()) / pace);
                if (wait <= 320 && !due) { due = true; main.postDelayed(begin, Math.max(0, wait)); }
            } else {
                int d = cur.getDuration(), left = (int) ((d - pos()) / pace), f = Math.min(auto ? 5000 : fade, (int) (Math.min(d, next.getDuration()) / 3 / pace));
                if (left > 0 && left <= f) blend(left, null);
            }
        }
        main.postDelayed(this, fade > 0 || auto ? 200 : 1000);
    }};

    // One part of a song, over and over
    private long loopId; private int loopA, loopB;
    private boolean looping() { return loopB > 0 && item(index).optLong("i") == loopId; }
    private final Runnable around = new Runnable() { @Override public void run() {
        main.removeCallbacks(this);
        if (!looping()) { loopB = 0; return; }
        int left = 250;
        if (wantPlay && ready) {
            int d = cur.getDuration(), end = d > 0 ? Math.min(loopB, d - 200) : loopB, p = pos();
            if (p >= end) { cur.seekTo(loopA); push(); } else left = (int) Math.min(250, Math.max(8, (end - p) / pace));
        }
        main.postDelayed(this, left);
    }};

    private final Runnable ramp = new Runnable() { @Override public void run() {
        if (!fading) return;
        double t = (android.os.SystemClock.uptimeMillis() - fadeAt) / (double) fadeLen;
        if (t >= 1) { endFade(); return; }
        float g = gain(index);
        volume(cur, (float) (g * Math.sin(t * Math.PI / 2)));
        if (old != null) volume(old, (float) (oldVol * Math.cos(t * Math.PI / 2)));
        long el = android.os.SystemClock.uptimeMillis() - fadeAt;
        if (mix != null && mix.optInt("beat") == 1 && old != null && el > 150 && el - synced > (el < 1700 ? 250 : 2000)) {
            // Starting takes a moment: catch up while it's still quiet, then hold the beat.
            synced = el;
            double r = mix.optDouble("rate", 1), off = mix.optInt("from") + (old.getCurrentPosition() - mix.optInt("at")) * r - cur.getCurrentPosition(), lim = el < 1700 ? .1 : .012;
            if (Math.abs(off) > 6 || nudged) { nudged = Math.abs(off) > 6; speed(cur, r * (1 + Math.max(-lim, Math.min(lim, off / (el < 1700 ? 500 : 2500))))); }
        }
        main.postDelayed(this, 40);
    }};

    private long synced; private boolean nudged;

    /** The page's plan for going from this song to the one lined up, if it still applies. */
    private JSONObject plan() {
        JSONObject m = auto ? item(index).optJSONObject("m") : null;
        return m != null && nextIndex >= 0 && m.optLong("n") == item(nextIndex).optLong("i") ? m : null;
    }

    private final Runnable begin = new Runnable() { @Override public void run() {
        due = false;
        JSONObject m = plan();
        if (wantPlay && ready && !fading && next != null && nextReady && m != null) blend((int) (m.optInt("len", 5000) / pace), m);
    }};

    /** After a mix, brings the new song back to its own tempo over 8 seconds. */
    private final Runnable settle = new Runnable() { @Override public void run() {
        double r = mix == null ? 1 : mix.optDouble("rate", 1);
        ease += .05;
        if (cur == null || !wantPlay) { mix = null; return; } // setting a speed would start a paused player
        if (ease >= 1) { mix = null; speed(cur, 1); push(); return; }
        speed(cur, r + (1 - r) * ease);
        main.postDelayed(this, 400);
    }};

    // Speed, pitch and the equalizer. At pace 1 with no pitch and no equalizer, songs are played untouched.
    private double pace = 1, pitch = 1; private int sound; private android.media.audiofx.Equalizer bands;
    private boolean plain() { return pace == 1 && pitch == 1; }

    private void tone(JSONObject o) {
        boolean was = plain(); double p = pace, k = pitch;
        pace = Math.max(.25, Math.min(3, o.optDouble("speed", 1)));
        pitch = o.optBoolean("link") ? pace : Math.pow(2, o.optDouble("pitch", 0) / 12);
        equalize(o.optJSONArray("eq"));
        if (p == pace && k == pitch) return;
        if (fading) endFade();
        main.removeCallbacks(settle); main.removeCallbacks(begin); due = false; mix = null;
        if (cur != null && ready && wantPlay) speed(cur, 1); else retune = true;
        if (was != plain()) armNext(); // a song can only be joined to the next without a gap at its own speed
    }
    private boolean retune;

    private static final int[] HZ = { 60, 230, 910, 3600, 14000 };
    private void equalize(JSONArray g) {
        try {
            if (g == null) { if (bands != null) { bands.release(); bands = null; } return; }
            if (bands == null) { bands = new android.media.audiofx.Equalizer(0, sound); bands.setEnabled(true); }
            short[] lim = bands.getBandLevelRange();
            for (short b = 0; b < bands.getNumberOfBands(); b++) { // phones differ in their bands, so find each one's place among ours
                double f = bands.getCenterFreq(b) / 1000.0; int i = 0; while (i < 3 && f > HZ[i + 1]) i++;
                double t = Math.max(0, Math.min(1, Math.log(f / HZ[i]) / Math.log((double) HZ[i + 1] / HZ[i]))), v = (g.optDouble(i) * (1 - t) + g.optDouble(i + 1) * t) * 100;
                bands.setBandLevel(b, (short) Math.max(lim[0], Math.min(lim[1], v)));
            }
        } catch (RuntimeException e) { android.util.Log.w("Runout", "equalizer", e); if (bands != null) { bands.release(); bands = null; } Main.js("TONE.flat()"); }
    }

    /** Starts a player, at the chosen speed and pitch. */
    private void go(MediaPlayer m) { m.start(); if (!plain() || retune) { speed(m, 1); if (m == cur) retune = false; } }

    /** Changes tempo without changing pitch, on top of the speed and pitch someone chose. */
    private void speed(MediaPlayer m, double r) {
        if (m == null) return;
        try { m.setPlaybackParams(new android.media.PlaybackParams().setSpeed((float) (r * pace)).setPitch((float) pitch)); }
        catch (RuntimeException e) { android.util.Log.w("Runout", "speed", e); } // this song just plays at its own tempo
    }

    private static void volume(MediaPlayer m, float v) { try { m.setVolume(v, v); } catch (RuntimeException e) { /* just ended */ } }

    private float gain(int i) { return (even ? (float) Math.min(1, item(i).optDouble("g", 1)) : 1f) * rise; }

    /** Whether song n should blend into song i, rather than follow it exactly. */
    private boolean blends(int i, int n) {
        if ((fade <= 0 && !auto) || n < 0 || n == i) return false;
        JSONObject a = item(i), b = item(n);
        if (Math.max(a.optLong("d"), b.optLong("d")) > longest) return false;
        boolean follows = !a.optString("b").isEmpty() && a.optString("b").equals(b.optString("b")) && b.optInt("o") == a.optInt("o") + 1;
        return !(seam && follows);
    }

    private void blend(int len, JSONObject m) {
        main.removeCallbacks(settle); main.removeCallbacks(begin); due = false;
        mix = m; synced = 0; nudged = false;
        old = cur; oldVol = gain(index);
        cur = next; index = nextIndex; next = null; nextReady = false;
        counted = false; ready = true; resumeAt = 0;
        fading = true; fadeLen = Math.max(1, len); fadeAt = android.os.SystemClock.uptimeMillis();
        volume(cur, 0); go(cur);
        if (m != null && m.optDouble("rate", 1) != 1) speed(cur, m.optDouble("rate", 1));
        main.post(ramp);
        armNext(); loadArt(); remember(); show(); handOff();
    }

    private void endFade() {
        fading = false;
        main.removeCallbacks(ramp);
        if (old != null) old.release();
        old = null;
        if (cur != null) volume(cur, gain(index));
        if (mix == null) return;
        if (cur != null && wantPlay && mix.optDouble("rate", 1) != 1) { ease = 0; main.post(settle); }
        else { if (cur != null && (nudged || mix.optDouble("rate", 1) != 1)) speed(cur, 1); mix = null; }
    }

    /** Leaves a note for other devices, so they can offer to carry on from here. */
    private void handOff() {
        try {
            JSONArray keys = new JSONArray();
            for (int i = Math.max(0, index); i < queue.length() && keys.length() < 300; i++) keys.put(item(i).optString("k"));
            final String s = new JSONObject().put("v", 1).put("t", System.currentTimeMillis()).put("label", android.os.Build.MODEL).put("pos", pos()).put("playing", wantPlay).put("q", keys).toString();
            io.execute(new Runnable() { @Override public void run() { Store.writeOwn(Player.this, "now", s, null); } });
        } catch (Exception e) { android.util.Log.w("Runout", "hand-off", e); }
    }

    // ---- the alarm clock

    private JSONObject ringing; private float rise = 1; private long riseAt; private MediaPlayer bell;

    /** What's ringing, for the page: "" when nothing is. */
    static String rings() { Player p = self; JSONObject a = p == null ? null : p.ringing; return a == null ? "" : a.toString(); }

    private void ring(String how, long id) {
        if (!how.equals("ring")) { settleAlarm(how.substring(5)); return; }
        startForeground(1, notification(item(index), null)); foreground = true; // Android gives us five seconds to do this
        JSONObject a = Alarm.take(this, id); JSONArray q = a.optJSONArray("q");
        a.remove("q");
        if (fading) endFade();
        hush(); drop(); wantPlay = false; ringing = a; failures = 0; sleepAt = System.currentTimeMillis() + 30 * 60000L; // nobody there: stop after half an hour
        if (a.optBoolean("mix") && q != null) { // in a new order every morning
            List<Object> l = new ArrayList<Object>(); for (int i = 0; i < q.length(); i++) l.add(q.opt(i));
            java.util.Collections.shuffle(l); q = new JSONArray(l);
        }
        main.removeCallbacks(rising); rise = 1;
        if (a.optBoolean("rise")) { rise = .05f; riseAt = android.os.SystemClock.uptimeMillis(); main.post(rising); }
        if (q == null || q.length() == 0) bell();
        else { queue = q; repeat = ALL; loopB = 0; start(0, 0, true); saveQueue(); if (!wantPlay) bell(); }
        Alarm.show(this, item(index).optString("t"));
        Main.js("app.alarm()");
    }

    private final Runnable rising = new Runnable() { @Override public void run() {
        double t = Math.min(1, (android.os.SystemClock.uptimeMillis() - riseAt) / 30000.0);
        rise = (float) (.05 + .95 * Math.pow(t, 1.6));
        if (cur != null && !fading) volume(cur, gain(index));
        if (bell != null) volume(bell, rise);
        if (t < 1) main.postDelayed(this, 250);
    }};

    /** None of the songs could be played: the phone's own alarm sound, so it always wakes someone. */
    private void bell() {
        hush();
        try {
            bell = new MediaPlayer();
            bell.setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build());
            android.net.Uri u = android.media.RingtoneManager.getActualDefaultRingtoneUri(this, android.media.RingtoneManager.TYPE_ALARM);
            bell.setDataSource(this, u != null ? u : android.provider.Settings.System.DEFAULT_ALARM_ALERT_URI);
            bell.setLooping(true); bell.prepare(); volume(bell, rise); bell.start();
        } catch (Exception e) { android.util.Log.e("Runout", "bell", e); hush(); }
        wantPlay = true; show(); main.removeCallbacks(tick); main.postDelayed(tick, 200); // so it stops by itself in the end, and the pause buttons work
    }

    private void hush() { if (bell != null) { bell.release(); bell = null; wantPlay = false; } }
    private void quiet() { hush(); main.removeCallbacks(rising); rise = 1; if (ringing != null) { ringing = null; sleepAt = 0; Alarm.hide(this); Main.js("app.alarm()"); } }

    /** stop, snooze or keep */
    void settleAlarm(String how) {
        JSONObject a = ringing;
        if (a == null) { Alarm.hide(this); if (!wantPlay) stopForeground(true); return; }
        if (how.equals("snooze")) Alarm.snooze(this, a.optLong("id"));
        boolean bells = bell != null;
        if (how.equals("keep") && !bells) { ringing = null; sleepAt = 0; Alarm.hide(this); rise = 1; main.removeCallbacks(rising); if (cur != null && !fading) volume(cur, gain(index)); Main.js("app.alarm()"); push(); return; }
        sleepAt = 0;
        if (bells) { quiet(); wantPlay = false; show(); } else pause();
        main.removeCallbacks(rising); rise = 1;
    }

    // ---- commands from the page

    void command(String cmd, String arg) {
        try {
            if (cmd.equals("play") || cmd.equals("queue")) {
                JSONObject o = new JSONObject(arg);
                queue = o.getJSONArray("q");
                if (cmd.equals("play")) { quiet(); failures = 0; start(o.getInt("i"), o.optInt("at"), true); }
                else { index = o.getInt("i"); if (index < 0 || queue.length() == 0) clear(); else { armNext(); push(); } }
                saveQueue();
            }
            else if (cmd.equals("toggle")) toggle();
            else if (cmd.equals("next")) skip(1);
            else if (cmd.equals("prev")) back();
            else if (cmd.equals("jump")) { failures = 0; start(Integer.parseInt(arg), 0, true); }
            else if (cmd.equals("seek")) seek(Integer.parseInt(arg));
            else if (cmd.equals("loop")) {
                JSONObject o = arg.isEmpty() ? null : new JSONObject(arg);
                loopId = o == null ? 0 : o.getLong("i"); loopA = o == null ? 0 : o.getInt("a"); loopB = o == null ? 0 : o.getInt("b");
                main.removeCallbacks(begin); due = false;
                if (fading && loopB > 0) endFade();
                armNext(); main.removeCallbacks(around); if (loopB > 0) main.post(around);
            }
            else if (cmd.equals("tone")) { Store.prefs(this).edit().putString("tone", arg).apply(); tone(new JSONObject(arg)); push(); }
            else if (cmd.equals("repeat")) { repeat = Integer.parseInt(arg); armNext(); remember(); push(); }
            else if (cmd.equals("set")) {
                JSONObject o = new JSONObject(arg);
                fade = o.getInt("fade"); seam = o.getBoolean("seam"); even = o.getBoolean("even"); auto = o.optBoolean("auto"); longest = o.optLong("long", Long.MAX_VALUE);
                Store.prefs(this).edit().putInt("fade", fade).putBoolean("seam", seam).putBoolean("even", even).putBoolean("auto", auto).putInt("long", (int) Math.min(Integer.MAX_VALUE, longest)).apply();
                if (cur != null && !fading) volume(cur, gain(index));
                armNext();
            }
            else if (cmd.equals("mix")) {
                JSONArray l = new JSONArray(arg);
                for (int k = 0; k < l.length(); k++) {
                    JSONObject o = l.getJSONObject(k), m = o.getJSONObject("m");
                    for (int i = 0; i < queue.length(); i++)
                        if (item(i).optLong("i") == o.getLong("i") && item(i + 1 < queue.length() ? i + 1 : 0).optLong("i") == m.getLong("n")) item(i).put("m", m);
                }
                seekNext();
            }
            else if (cmd.equals("gain")) {
                JSONObject o = new JSONObject(arg);
                for (int i = 0; i < queue.length(); i++) if (item(i).optLong("i") == o.getLong("i")) item(i).put("g", o.getDouble("g"));
                if (cur != null && !fading) volume(cur, gain(index));
                if (next != null) volume(next, gain(nextIndex));
            }
            else if (cmd.equals("sleep")) { int m = Integer.parseInt(arg); sleepAt = m > 0 ? System.currentTimeMillis() + m * 60000L : 0; push(); }
        } catch (Exception e) { android.util.Log.e("Runout", cmd, e); }
    }

    // ---- playback

    private JSONObject item(int i) { JSONObject o = queue.optJSONObject(i); return o == null ? new JSONObject() : o; }

    private MediaPlayer make(int i) throws Exception {
        MediaPlayer m = new MediaPlayer();
        m.setAudioSessionId(sound); // one for all, so the equalizer covers each song as it comes
        m.setAudioAttributes(new AudioAttributes.Builder().setUsage(ringing != null ? AudioAttributes.USAGE_ALARM : AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build());
        try { m.setDataSource(this, ContentUris.withAppendedId(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, item(i).optLong("i"))); }
        catch (Exception e) { m.release(); throw e; }
        volume(m, gain(i));
        return m;
    }

    private void start(int i, int at, boolean playNow) {
        if (i < 0 || i >= queue.length()) return;
        drop();
        index = i; counted = false; ready = false; resumeAt = at; wantPlay = playNow;
        if (playNow && !focus()) { wantPlay = false; }
        try {
            final MediaPlayer m = make(i);
            cur = m;
            m.setOnPreparedListener(new MediaPlayer.OnPreparedListener() { @Override public void onPrepared(MediaPlayer x) {
                if (x != cur) return;
                ready = true;
                if (resumeAt > 0) x.seekTo(resumeAt);
                if (wantPlay) { go(x); failures = 0; }
                armNext(); show();
            }});
            listen(m);
            m.prepareAsync();
        } catch (Exception e) { android.util.Log.w("Runout", "open", e); failed(); return; }
        loadArt(); remember(); show(); if (playNow) handOff();
    }

    private void listen(MediaPlayer m) {
        m.setOnCompletionListener(new MediaPlayer.OnCompletionListener() { @Override public void onCompletion(MediaPlayer x) { if (x == cur) ended(); else if (x == old) { old = null; x.release(); } } });
        m.setOnErrorListener(new MediaPlayer.OnErrorListener() { @Override public boolean onError(MediaPlayer x, int w, int e) {
            if (x == cur) failed(); else if (x == next) dropNext(); else if (x == old) { old = null; x.release(); }
            return true;
        }});
    }

    private void failed() {
        String name = item(index).optString("t");
        boolean was = wantPlay;
        drop(); wantPlay = false;
        Main.js("app.failed(" + JSONObject.quote(name) + ")");
        if (was && ++failures < 5 && index + 1 < queue.length()) start(index + 1, 0, true);
        else if (was && ringing != null) bell();
        else show();
    }

    /** The song after this one is opened early and handed to the current player, so albums play without gaps. */
    private void armNext() {
        dropNext();
        if (cur == null || !ready || looping()) return;
        int n = repeat == ONE ? index : index + 1 < queue.length() ? index + 1 : repeat == ALL ? 0 : -1;
        if (n < 0) return;
        try {
            final MediaPlayer m = make(n);
            next = m; nextIndex = n;
            m.setOnPreparedListener(new MediaPlayer.OnPreparedListener() { @Override public void onPrepared(MediaPlayer x) {
                if (x != next || cur == null) return;
                nextReady = true;
                if (blends(index, nextIndex)) { seekNext(); return; } // started by tick, a few seconds early
                if (!plain()) return; // ended starts it instead
                try { cur.setNextMediaPlayer(x); chained = true; } catch (RuntimeException e) { dropNext(); }
            }});
            listen(m);
            m.prepareAsync();
        } catch (Exception e) { dropNext(); }
    }

    /** Lines the next song up at the point where its plan starts it. */
    private void seekNext() {
        JSONObject m = plan();
        if (m != null && next != null && nextReady && !chained && !next.isPlaying()) next.seekTo(m.optInt("from"));
    }

    private void ended() {
        if (looping()) { start(index, loopA, true); return; }
        if (next != null && nextReady) {
            MediaPlayer done = cur; boolean started = chained;
            if (fading) endFade();
            cur = next; index = nextIndex; next = null; nextReady = false; chained = false;
            done.release();
            counted = false; ready = true; resumeAt = 0;
            if (!started) { cur.seekTo(0); go(cur); }
            armNext(); loadArt(); remember(); show(); handOff();
            return;
        }
        int n = repeat == ONE ? index : index + 1 < queue.length() ? index + 1 : repeat == ALL ? 0 : -1;
        if (n >= 0) start(n, 0, true);
        else start(0, 0, false); // end of the queue: rewind and stop
    }

    private void toggle() { if (wantPlay) pause(); else play(); }

    private void play() {
        if (queue.length() == 0 || !focus()) return;
        if (cur == null) { start(Math.max(0, index), resumeAt, true); return; }
        wantPlay = true;
        if (ready) go(cur);
        show();
    }

    private void pause() {
        resumeOnFocus = false;
        if (!wantPlay) return;
        wantPlay = false;
        if (ringing != null) { ringing = null; Alarm.hide(this); Main.js("app.alarm()"); }
        hush();
        main.removeCallbacks(begin); due = false;
        if (fading) endFade();
        if (mix != null) { main.removeCallbacks(settle); mix = null; speed(cur, 1); }
        if (ready) cur.pause();
        remember(); show(); handOff();
    }

    private void skip(int by) {
        int n = index + by;
        if (n >= queue.length()) n = repeat == ALL ? 0 : -1;
        if (n >= 0) { failures = 0; start(n, 0, true); }
    }

    private void back() { if (pos() > 3000 || index <= 0) seek(0); else skip(-1); }

    private void seek(int p) { resumeAt = p; if (ready) cur.seekTo(p); remember(p); show(p); }

    private int pos() { return ready && cur != null ? cur.getCurrentPosition() : resumeAt; }

    private void dropNext() {
        if (chained && cur != null && ready) try { cur.setNextMediaPlayer(null); } catch (RuntimeException e) { /* already finished */ }
        if (next != null) next.release();
        next = null; nextReady = false; chained = false;
    }

    private void drop() {
        dropNext();
        main.removeCallbacks(begin); main.removeCallbacks(settle); due = false; mix = null;
        endFade();
        if (cur != null) cur.release();
        cur = null; ready = false;
    }

    private void clear() {
        drop(); queue = new JSONArray(); index = -1; wantPlay = false; resumeAt = 0;
        audio.abandonAudioFocus(this);
        awake.release();
        session.setActive(false);
        stopForeground(true); foreground = false;
        remember(); push();
    }

    private boolean focus() {
        return audio.requestAudioFocus(this, AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN) == AudioManager.AUDIOFOCUS_REQUEST_GRANTED;
    }

    @Override public void onAudioFocusChange(int f) {
        if (f == AudioManager.AUDIOFOCUS_LOSS) pause();
        else if (f == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT) { boolean was = wantPlay; pause(); resumeOnFocus = was; }
        else if (f == AudioManager.AUDIOFOCUS_GAIN && resumeOnFocus) { resumeOnFocus = false; play(); }
        // a brief "duck" is handled by Android itself
    }

    // ---- remembering where we were

    private File queueFile() { return new File(getFilesDir(), "queue.json"); }

    private void saveQueue() {
        final String s = queue.toString();
        io.execute(new Runnable() { @Override public void run() {
            try { Store.put(queueFile(), s); } catch (Exception e) { android.util.Log.w("Runout", "queue", e); }
        }});
        remember();
    }

    private void remember() { remember(pos()); }
    private void remember(int p) { Store.prefs(this).edit().putInt("index", index).putInt("pos", p).putInt("repeat", repeat).apply(); }

    private void restore() {
        try {
            if (queueFile().exists()) queue = new JSONArray(Store.read(queueFile()));
            repeat = Store.prefs(this).getInt("repeat", NONE);
            index = Store.prefs(this).getInt("index", -1);
            resumeAt = Store.prefs(this).getInt("pos", 0);
            if (index >= queue.length()) { index = queue.length() - 1; resumeAt = 0; }
        } catch (Exception e) { queue = new JSONArray(); index = -1; }
    }

    /** Called off the main thread, once, when the page loads. */
    static String snapshot(final Context c) throws Exception {
        final java.util.concurrent.ArrayBlockingQueue<String> box = new java.util.concurrent.ArrayBlockingQueue<String>(1);
        run(c, new Task() { @Override public void run(Player p) {
            try { box.offer(p.state(p.pos()).put("q", p.queue).toString()); } catch (Exception e) { box.offer("{}"); }
        }});
        String s = box.poll(3, java.util.concurrent.TimeUnit.SECONDS);
        return s == null ? "{}" : s;
    }

    private JSONObject state(int p) throws org.json.JSONException {
        return new JSONObject().put("i", index).put("id", item(index).optLong("i")).put("playing", wantPlay).put("pos", p)
            .put("dur", ready ? cur.getDuration() : 0).put("repeat", repeat).put("sleep", sleepAt);
    }

    // ---- telling the page, the lock screen and the notification

    private void push() { push(pos()); }
    private void push(int p) { try { Main.js("app.state(" + state(p) + ")"); } catch (Exception e) { /* page not up */ } }

    private void show() { show(pos()); }
    private void show(int p) {
        if (wantPlay) awake.acquire(); else awake.release();
        push(p);
        if (index < 0) return;
        JSONObject o = item(index);
        MediaMetadata.Builder m = new MediaMetadata.Builder()
            .putString(MediaMetadata.METADATA_KEY_TITLE, o.optString("t"))
            .putString(MediaMetadata.METADATA_KEY_ARTIST, o.optString("a"))
            .putString(MediaMetadata.METADATA_KEY_ALBUM, o.optString("l"))
            .putLong(MediaMetadata.METADATA_KEY_DURATION, ready ? cur.getDuration() : o.optLong("d", -1));
        Bitmap b = artName.equals(o.optString("c")) ? art : null;
        if (b != null) m.putBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART, b);
        session.setMetadata(m.build());
        session.setPlaybackState(new PlaybackState.Builder()
            .setActions(PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE | PlaybackState.ACTION_PLAY_PAUSE | PlaybackState.ACTION_STOP
                | PlaybackState.ACTION_SKIP_TO_NEXT | PlaybackState.ACTION_SKIP_TO_PREVIOUS | PlaybackState.ACTION_SEEK_TO)
            .setState(wantPlay ? (ready ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_BUFFERING) : PlaybackState.STATE_PAUSED, p, wantPlay && ready ? (float) pace : 0f)
            .build());
        main.removeCallbacks(idle);
        if (wantPlay) {
            session.setActive(true);
            startForeground(1, notification(o, b)); foreground = true;
            main.removeCallbacks(tick); main.postDelayed(tick, 200);
        } else if (foreground) {
            ((NotificationManager) getSystemService(NOTIFICATION_SERVICE)).notify(1, notification(o, b));
            main.postDelayed(idle, IDLE_MS);
        }
    }

    private Notification notification(JSONObject o, Bitmap b) {
        Notification.Builder n = new Notification.Builder(this);
        try { Notification.Builder.class.getMethod("setChannelId", String.class).invoke(n, CHANNEL); }
        catch (Exception e) { throw new IllegalStateException(e); }
        n.setSmallIcon(R.drawable.small).setContentTitle(o.optString("t")).setContentText(o.optString("a"))
         .setContentIntent(open()).setVisibility(Notification.VISIBILITY_PUBLIC).setShowWhen(false).setOngoing(wantPlay);
        if (b != null) n.setLargeIcon(b);
        action(n, R.drawable.prev, "Previous", "prev");
        action(n, wantPlay ? R.drawable.pause : R.drawable.play, wantPlay ? "Pause" : "Play", "toggle");
        action(n, R.drawable.next, "Next", "next");
        n.setStyle(new Notification.MediaStyle().setMediaSession(session.getSessionToken()).setShowActionsInCompactView(0, 1, 2));
        return n.build();
    }

    private void action(Notification.Builder n, int icon, String label, String a) {
        PendingIntent p = PendingIntent.getService(this, 0, new Intent(this, Player.class).setAction(a),
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        n.addAction(new Notification.Action.Builder(android.graphics.drawable.Icon.createWithResource(this, icon), label, p).build());
    }

    private PendingIntent open() {
        return PendingIntent.getActivity(this, 0, new Intent(this, Main.class), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /** NotificationChannel arrived in Android 8; the build's API level is older, so it is reached by name. */
    private void channel() {
        try {
            Class<?> k = Class.forName("android.app.NotificationChannel");
            Object ch = k.getConstructor(String.class, CharSequence.class, int.class).newInstance(CHANNEL, "Playback", 2 /* low: silent */);
            NotificationManager.class.getMethod("createNotificationChannel", k).invoke(getSystemService(NOTIFICATION_SERVICE), ch);
        } catch (Exception e) { throw new IllegalStateException(e); }
    }

    private void loadArt() {
        final String name = item(index).optString("c");
        if (name.equals(artName) || name.isEmpty()) return;
        io.execute(new Runnable() { @Override public void run() {
            Bitmap b = null;
            try { File f = Art.file(Player.this, name); if (f != null) b = BitmapFactory.decodeFile(f.getPath()); }
            catch (Exception e) { android.util.Log.w("Runout", "art", e); }
            final Bitmap got = b;
            main.post(new Runnable() { @Override public void run() {
                if (self != Player.this || !name.equals(item(index).optString("c"))) return;
                art = got; artName = name; show();
            }});
        }});
    }
}
