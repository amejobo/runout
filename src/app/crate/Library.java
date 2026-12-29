package app.crate;

import android.content.Context;
import android.database.Cursor;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import java.io.File;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.atomic.AtomicInteger;
import org.json.JSONArray;
import org.json.JSONObject;

/** Reads the phone's own index of audio files. Files are never modified. */
final class Library {
    private static final String[] BASE = { "_id", "title", "artist", "album", "track", "duration", "year", "_data", "date_added", "date_modified", "_size" };

    static String root() { return Environment.getExternalStorageDirectory().getPath() + "/"; }
    /** True when Runout is limited to its own folder instead of everything on the phone. */
    static volatile boolean only;
    /** "Runout Music", or "Crate Music" if it was set up before the app was renamed. */
    static String own() {
        String[] in = new File(root() + "Runout Music").list();
        boolean used = false;
        if (in != null) for (String n : in) used |= !n.startsWith(".") && !n.equals("Crate");
        return !used && new File(root() + "Crate Music").isDirectory() ? "Crate Music" : "Runout Music";
    }
    static String music() { return root() + (only ? own() : Environment.DIRECTORY_MUSIC) + "/"; }

    /** Switches between the two. Returns false, changing nothing, if the folder can't be made. */
    static boolean setOnly(Context c, boolean on) {
        File d = new File(root() + own());
        if (on && !d.isDirectory() && !d.mkdirs()) return false;
        Store.prefs(c).edit().putBoolean("only", on).commit();
        only = on;
        return true;
    }

    /** Path relative to the music folder, so the same key works on a computer holding the same folder. */
    static String key(String path) { return key(path, music()); }

    /** music is passed in where there are many: finding it out means looking at the disk. */
    private static String key(String path, String music) {
        if (path.startsWith(music)) return path.substring(music.length());
        if (path.startsWith(root())) return "../" + path.substring(root().length());
        return path;
    }

    private static boolean learning;

    static String query(Context c) throws Exception {
        String music = music();
        final File tags = new File(c.getFilesDir(), "advisory.txt");
        final List<String> all = new ArrayList<String>(), fresh = new ArrayList<String>();
        String[] more = Arrays.copyOf(BASE, BASE.length + 1), most = Arrays.copyOf(BASE, BASE.length + 2);
        more[BASE.length] = most[BASE.length] = "album_artist";
        most[BASE.length + 1] = "genre";
        Cursor q = null;
        if (Build.VERSION.SDK_INT >= 30) try { q = ask(c, most); } catch (RuntimeException e) { /* not on this phone */ }
        Map<Long, String> genres = q == null ? genres(c) : null;
        if (q == null) try { q = ask(c, more); } catch (RuntimeException e) { q = ask(c, BASE); }
        JSONArray out = new JSONArray();
        if (q != null) try {
            boolean aa = q.getColumnCount() > BASE.length;
            while (q.moveToNext()) {
                String path = q.getString(7);
                if (path == null || q.getLong(5) <= 0 || (only && !path.startsWith(music))) continue;
                int flag = Advisory.of(tags, path, q.getLong(9));
                all.add(q.getLong(9) + " " + path);
                if (flag < 0) fresh.add(q.getLong(9) + " " + path);
                JSONArray r = new JSONArray();
                r.put(q.getLong(0)).put(key(path, music)).put(str(q, 1)).put(str(q, 2)).put(str(q, 3))
                 .put(aa ? str(q, BASE.length) : "").put(q.getInt(4)).put(q.getLong(5)).put(q.getInt(6)).put(q.getLong(8)).put(q.getLong(9))
                 .put(Math.round(q.getLong(10) * 8.0 / q.getLong(5))).put(Math.max(flag, 0))
                 .put(genres == null ? str(q, BASE.length + 1) : genres.containsKey(q.getLong(0)) ? genres.get(q.getLong(0)) : "");
                out.put(r);
            }
        } finally { q.close(); }
        synchronized (Library.class) {
            if (!fresh.isEmpty() && !learning) { // the list goes out now; labels in new files follow
                learning = true;
                new Thread() { @Override public void run() {
                    setPriority(MIN_PRIORITY);
                    try { Advisory.learn(tags, all, fresh); } finally { synchronized (Library.class) { learning = false; } }
                    Main.js("app.resumed()");
                }}.start();
            }
        }
        return new JSONObject().put("only", only).put("songs", out).toString();
    }

    /** Before Android 11, genres are in tables of their own: which songs belong to each. */
    private static Map<Long, String> genres(Context c) {
        Map<Long, String> out = new HashMap<Long, String>();
        try {
            Cursor g = c.getContentResolver().query(MediaStore.Audio.Genres.EXTERNAL_CONTENT_URI, new String[]{ "_id", "name" }, null, null, null);
            if (g == null) return out;
            try {
                while (g.moveToNext()) {
                    String name = str(g, 1);
                    if (name.isEmpty()) continue;
                    Cursor m = c.getContentResolver().query(MediaStore.Audio.Genres.Members.getContentUri("external", g.getLong(0)), new String[]{ "audio_id" }, null, null, null);
                    if (m == null) continue;
                    try { while (m.moveToNext()) { String had = out.get(m.getLong(0)); out.put(m.getLong(0), had == null ? name : had + ";" + name); } } finally { m.close(); }
                }
            } finally { g.close(); }
        } catch (RuntimeException e) { /* the songs matter more than their genres */ }
        return out;
    }

    private static Cursor ask(Context c, String[] cols) {
        return c.getContentResolver().query(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, cols, "is_music != 0", null, null);
    }

    private static String str(Cursor q, int i) { String s = q.getString(i); return s == null || s.equals("<unknown>") ? "" : s; }

    /** Finds audio files Android has not indexed yet in Music and Download, and has it index them. */
    static void scanNew(Context c, boolean quiet, final Runnable done) {
        Set<String> known = new HashSet<String>();
        try {
            Cursor q = c.getContentResolver().query(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, new String[]{ "_data" }, null, null, null);
            if (q != null) try {
                while (q.moveToNext()) {
                    String p = q.getString(0);
                    if (p == null) continue;
                    known.add(p);
                }
            } finally { q.close(); }
        } catch (RuntimeException e) { if (!quiet) done.run(); return; }
        List<String> todo = new ArrayList<String>();
        for (String p : known) if (!new File(p).exists()) todo.add(p); // deleted files: rescanning drops them
        walk(new File(music()), known, todo, 0);
        if (!only) walk(new File(root() + Environment.DIRECTORY_DOWNLOADS), known, todo, 0);
        if (todo.isEmpty()) { if (!quiet) done.run(); return; }
        final AtomicInteger left = new AtomicInteger(todo.size());
        MediaScannerConnection.scanFile(c.getApplicationContext(), todo.toArray(new String[0]), null,
            new MediaScannerConnection.OnScanCompletedListener() {
                @Override public void onScanCompleted(String p, Uri u) { if (left.decrementAndGet() == 0) done.run(); }
            });
    }

    private static void walk(File dir, Set<String> known, List<String> out, int depth) {
        File[] fs = dir.listFiles();
        if (fs == null || depth > 12) return;
        for (File f : fs) {
            if (f.getName().startsWith(".")) continue;
            if (f.isDirectory()) walk(f, known, out, depth + 1);
            else if (audio(f.getName()) && !known.contains(f.getPath())) out.add(f.getPath());
        }
    }

    static boolean audio(String n) {
        return n.toLowerCase(Locale.ROOT).matches(".*\\.(mp3|m4a|aac|flac|ogg|oga|opus|wav|mka)$");
    }
}
