package app.crate;

import android.content.Context;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * The only way out to the internet, and only to these: Deezer or LRCLIB when the page looks something up, and when a language is
 * picked, this project's own page on GitHub and the files Mozilla keeps for translating. Updater asks GitHub about new versions.
 * Reads as one line, the status or 0 for no answer, then the text; for a picture, the name it was put away under.
 * Nothing is sent until the first read, which happens on a thread of its own and so holds up nothing else.
 */
final class Net extends InputStream {
    private final Context c;
    private final String url;
    private final boolean picture;
    private InputStream in;

    Net(Context c, String url, boolean picture) { this.c = c; this.url = url; this.picture = picture; }

    static boolean allowed(URL u, boolean picture) {
        String h = u.getHost().toLowerCase(java.util.Locale.ROOT);
        if (!u.getProtocol().equals("https") || u.getPort() != -1 || u.getUserInfo() != null) return false;
        return picture ? h.endsWith(".dzcdn.net") || h.endsWith(".deezer.com") : h.equals("api.deezer.com") || h.equals("lrclib.net") || h.equals("raw.githubusercontent.com") && u.getPath().startsWith("/amejobo/runout/main/languages/") || u.toString().equals("https://api.github.com/repos/amejobo/runout/releases/latest");
    }

    /** A large file, handed over as it comes in rather than held here. Null when there is none to be had. */
    static InputStream large(String url) {
        try {
            URL u = new URL(url);
            if (!u.getProtocol().equals("https") || u.getPort() != -1 || u.getUserInfo() != null || !u.getHost().equals("firefox-settings-attachments.cdn.mozilla.net")) return null;
            HttpURLConnection h = (HttpURLConnection) u.openConnection();
            h.setConnectTimeout(15000);
            h.setReadTimeout(30000);
            h.setInstanceFollowRedirects(false);
            return h.getResponseCode() == 200 ? h.getInputStream() : null;
        } catch (IOException e) { android.util.Log.w("Runout", "language", e); return null; }
    }

    private byte[] answer() {
        HttpURLConnection h = null;
        try {
            URL u = new URL(url);
            if (!allowed(u, picture)) return "404\n".getBytes("UTF-8");
            h = (HttpURLConnection) u.openConnection();
            h.setConnectTimeout(15000);
            h.setReadTimeout(20000);
            h.setInstanceFollowRedirects(false);
            h.setRequestProperty("User-Agent", "Runout (music player for local files)");
            int code = h.getResponseCode();
            ByteArrayOutputStream b = new ByteArrayOutputStream();
            if (code != 200) return (code + "\n").getBytes("UTF-8");
            InputStream from = h.getInputStream();
            byte[] buf = new byte[16384];
            for (int n; (n = from.read(buf)) > 0; ) { b.write(buf, 0, n); if (b.size() > 12 << 20) throw new IOException("too big"); }
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            out.write("200\n".getBytes("UTF-8"));
            if (picture) out.write(putAway(b.toByteArray()).getBytes("UTF-8")); else b.writeTo(out);
            return out.toByteArray();
        } catch (Exception e) {
            android.util.Log.w("Runout", "look up", e);
            return new byte[]{ '0', '\n' };
        } finally { if (h != null) h.disconnect(); }
    }

    private String putAway(byte[] b) throws Exception {
        if (b.length < 4 || b[0] != (byte) 0xff || b[1] != (byte) 0xd8) return "";
        String n = "c" + Store.hash(b);
        File d = Store.waiting(c);
        d.mkdirs();
        synchronized (Net.class) { if (!new File(d, n + ".jpg").isFile()) Store.put(new File(d, n + ".jpg"), b); }
        return n;
    }

    private synchronized InputStream go() { if (in == null) in = new ByteArrayInputStream(answer()); return in; }
    @Override public int read() throws IOException { return go().read(); }
    @Override public int read(byte[] b, int at, int n) throws IOException { return go().read(b, at, n); }
    @Override public int available() { return in == null ? 0 : 1; }
}
