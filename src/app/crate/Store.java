package app.crate;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Likes, playlists, edits and play counts.
 * Each device writes only its own file in Music/Crate and reads everyone's, so syncing the
 * Music folder with any tool syncs these too, without two devices ever writing one file.
 */
final class Store {
    private static final Object LOCK = new Object();

    static SharedPreferences prefs(Context c) { return c.getSharedPreferences("crate", 0); }

    static synchronized String device(Context c) {
        String d = prefs(c).getString("device", null);
        if (d == null) {
            String id = Long.toString(System.nanoTime() ^ System.currentTimeMillis() * 31, 36).replace("-", "");
            d = Build.MODEL.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]+", "-") + "-" + id.substring(Math.max(0, id.length() - 4));
            prefs(c).edit().putString("device", d).commit();
        }
        return d;
    }

    static File shared() { return new File(Library.music() + "Crate"); }

    static String readAll(Context c) {
        JSONArray all = new JSONArray();
        synchronized (LOCK) {
            add(all, new File(c.getFilesDir(), "library.json"));
            File[] fs = shared().listFiles();
            if (fs != null) for (File f : fs) if (f.getName().endsWith(".json")) add(all, f);
        }
        return all.toString();
    }

    private static void add(JSONArray all, File f) {
        if (!f.exists()) return;
        try { all.put(new JSONObject(read(f))); }
        catch (Exception e) { android.util.Log.w("Runout", "skipped " + f, e); } // half-synced file: ignored until whole
    }

    /** Returns whether the copy in Music/Crate was written as well as the private one. */
    static boolean write(Context c, String json) {
        synchronized (LOCK) {
            try { put(new File(c.getFilesDir(), "library.json"), json); }
            catch (IOException e) { android.util.Log.e("Runout", "save", e); }
            try {
                File d = shared();
                if (!d.isDirectory() && !d.mkdirs()) return false;
                put(new File(d, device(c) + ".json"), json);
                return true;
            } catch (IOException e) { android.util.Log.w("Runout", "shared save", e); return false; }
        }
    }

    static void put(File f, String s) throws IOException { put(f, s.getBytes("UTF-8")); }

    static void put(File f, byte[] b) throws IOException {
        File t = new File(f.getPath() + ".tmp");
        FileOutputStream o = new FileOutputStream(t);
        try { o.write(b); o.getFD().sync(); } finally { o.close(); }
        if (!t.renameTo(f)) { t.delete(); throw new IOException("rename " + f); }
    }

    static String read(File f) throws IOException {
        FileInputStream in = new FileInputStream(f);
        try {
            ByteArrayOutputStream b = new ByteArrayOutputStream();
            byte[] buf = new byte[65536]; int n;
            while ((n = in.read(buf)) > 0) b.write(buf, 0, n);
            return b.toString("UTF-8");
        } finally { in.close(); }
    }

    /** Keeps a picture chosen as a cover, named by its contents. Returns that name, or "" if it couldn't be saved. */
    static String addCover(Context c, String b64) {
        try {
            byte[] b = android.util.Base64.decode(b64, android.util.Base64.DEFAULT);
            if (b.length < 4 || b[0] != (byte) 0xff || b[1] != (byte) 0xd8) return "";
            byte[] h = java.security.MessageDigest.getInstance("SHA-1").digest(b);
            StringBuilder n = new StringBuilder("c");
            for (int i = 0; i < 8; i++) n.append(String.format(Locale.ROOT, "%02x", h[i] & 255));
            File quiet = new File(shared(), ".nomedia"); // keeps covers out of the photo gallery
            try {
                File d = new File(shared(), "covers");
                if (!d.isDirectory() && !d.mkdirs()) throw new IOException("mkdir " + d);
                if (!quiet.exists()) put(quiet, "");
                put(new File(d, n + ".jpg"), b);
            } catch (IOException e) {
                android.util.Log.w("Runout", "shared cover", e);
                File d = new File(c.getFilesDir(), "covers");
                d.mkdirs();
                put(new File(d, n + ".jpg"), b);
            }
            return n.toString();
        } catch (Exception e) { android.util.Log.e("Runout", "cover", e); return ""; }
    }

    /** Small files each device keeps for the others: loudness, what's playing, when songs were played, lyrics. */
    static String readDir(String name) {
        JSONArray out = new JSONArray();
        if (!name.matches("loudness|mix|now|history|lyrics")) return "[]";
        File[] fs = new File(shared(), name).listFiles();
        if (fs != null) for (File f : fs) {
            String n = f.getName();
            if (n.startsWith(".") || !(n.endsWith(".json") || n.endsWith(".tsv"))) continue;
            try { out.put(new JSONArray().put(n).put(read(f))); } catch (IOException e) { /* half-synced: next time */ }
        }
        return out.toString();
    }

    static void writeOwn(Context c, String name, String text, String month) {
        File d = new File(shared(), name);
        if (!d.isDirectory() && !d.mkdirs()) return;
        synchronized (LOCK) {
            try {
                if (month == null) { put(new File(d, device(c) + ".json"), text); return; }
                FileOutputStream o = new FileOutputStream(new File(d, device(c) + "-" + month + ".tsv"), true);
                try { o.write(text.getBytes("UTF-8")); } finally { o.close(); }
            } catch (IOException e) { android.util.Log.w("Runout", name, e); }
        }
    }

    /** Lyrics saved by Runout on a computer, or a .lrc file beside the song. */
    static String lyrics(String key) {
        try {
            byte[] h = java.security.MessageDigest.getInstance("SHA-1").digest(key.getBytes("UTF-8"));
            StringBuilder n = new StringBuilder();
            for (int i = 0; i < 8; i++) n.append(String.format(Locale.ROOT, "%02x", h[i] & 255));
            File f = new File(shared(), "lyrics/" + n + ".json");
            if (f.isFile()) return new JSONObject(read(f)).toString();
            String p = key.startsWith("../") ? Library.root() + key.substring(3) : Library.music() + key;
            File l = new File(p.replaceFirst("\\.[^./]+$", ".lrc"));
            if (l.isFile()) return new JSONObject().put("synced", read(l)).put("plain", read(l).replaceAll("(?m)^\\[[^\\]]*\\]", "")).toString();
        } catch (Exception e) { android.util.Log.w("Runout", "lyrics", e); }
        return "{}";
    }

    // Plays are logged here because the page may not be running when a song finishes.
    static synchronized void logPlay(Context c, String key) {
        try {
            JSONArray a = new JSONArray(prefs(c).getString("plays", "[]"));
            a.put(new JSONArray().put(key).put(System.currentTimeMillis()));
            prefs(c).edit().putString("plays", a.toString()).apply();
        } catch (Exception e) { android.util.Log.w("Runout", "play log", e); }
    }

    static synchronized String takePlays(Context c) {
        String s = prefs(c).getString("plays", "[]");
        prefs(c).edit().remove("plays").apply();
        return s;
    }
}
