package app.crate;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.OutputStreamWriter;
import java.io.RandomAccessFile;
import java.io.Writer;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/** Whether a file says it's explicit (1) or clean (2); 0 when it doesn't say. Android's own index leaves this out. */
final class Advisory {
    private static Map<String, Integer> known; // "modified path" and what that file said, kept between starts

    private static synchronized Map<String, Integer> known(File at) {
        if (known != null) return known;
        known = new ConcurrentHashMap<String, Integer>();
        try {
            BufferedReader r = new BufferedReader(new InputStreamReader(new FileInputStream(at), "UTF-8"));
            try { for (String l; (l = r.readLine()) != null; ) if (l.length() > 2) known.put(l.substring(2), l.charAt(0) - '0'); } finally { r.close(); }
        } catch (IOException e) { /* the first time */ }
        return known;
    }

    /** What the file said when it was last read, or -1 if it hasn't been. Never opens the song itself. */
    static int of(File at, String path, long mod) {
        Integer v = known(at).get(mod + " " + path);
        return v == null ? -1 : v;
    }

    /** Reads the ones that are new, and keeps the answers for next time. Slow: not for a thread anyone waits on. */
    static void learn(File at, List<String> all, List<String> fresh) {
        Map<String, Integer> k = known(at);
        for (String s : fresh) k.put(s, read(s.substring(s.indexOf(' ') + 1)));
        k.keySet().retainAll(new HashSet<String>(all));
        try {
            File t = new File(at.getPath() + ".tmp");
            Writer w = new OutputStreamWriter(new FileOutputStream(t), "UTF-8");
            try { for (Map.Entry<String, Integer> e : k.entrySet()) if (e.getKey().indexOf('\n') < 0) w.write(e.getValue() + " " + e.getKey() + "\n"); } finally { w.close(); }
            t.renameTo(at);
        } catch (IOException e) { /* asked again next time */ }
    }

    static int read(String path) {
        try {
            RandomAccessFile f = new RandomAccessFile(path, "r");
            try { return read(f, path.toLowerCase(Locale.ROOT)); } finally { f.close(); }
        } catch (IOException e) { return 0; } catch (RuntimeException e) { return 0; }
    }

    static int read(RandomAccessFile f, String name) throws IOException {
        if (name.endsWith(".m4a") || name.endsWith(".mp4") || name.endsWith(".aac")) return mp4(f, 0, f.length(), 0);
        byte[] h = new byte[10];
        f.readFully(h);
        int end = 0;
        if (h[0] == 'I' && h[1] == 'D' && h[2] == '3') {
            end = 10 + safe(h, 6);
            int n = id3(f, h[3], (h[5] & 0x40) != 0, end);
            if (n > 0) return n;
        }
        f.seek(end);
        byte[] m = new byte[4];
        if (f.length() < end + 4) return 0;
        f.readFully(m);
        return m[0] == 'f' && m[1] == 'L' && m[2] == 'a' && m[3] == 'C' ? flac(f) : 0;
    }

    private static int safe(byte[] b, int i) { return (b[i] & 127) << 21 | (b[i + 1] & 127) << 14 | (b[i + 2] & 127) << 7 | b[i + 3] & 127; }
    private static int big(byte[] b, int i, int n) { int v = 0; while (n-- > 0) v = v << 8 | b[i++] & 255; return v; }
    private static int little(byte[] b, int i) { return b[i] & 255 | (b[i + 1] & 255) << 8 | (b[i + 2] & 255) << 16 | (b[i + 3] & 255) << 24; }
    private static int value(String s) { s = s.trim(); return s.equals("1") || s.equals("4") ? 1 : s.equals("2") ? 2 : 0; }

    private static int id3(RandomAccessFile f, int v, boolean more, int end) throws IOException {
        if (v < 3) return 0;
        long at = 10;
        byte[] h = new byte[10];
        if (more) { f.readFully(h, 0, 4); at += v == 4 ? safe(h, 0) : 4 + big(h, 0, 4); }
        while (at + 10 < end) {
            f.seek(at);
            f.readFully(h);
            if (h[0] == 0) break;
            int n = v == 4 ? safe(h, 4) : big(h, 4, 4);
            if (n <= 0 || at + 10 + n > end) break;
            if (h[0] == 'T' && h[1] == 'X' && h[2] == 'X' && h[3] == 'X' && n < 200) {
                byte[] b = new byte[n];
                f.readFully(b);
                String[] p = new String(b, 1, n - 1, b[0] == 1 ? "UTF-16" : b[0] == 2 ? "UTF-16BE" : b[0] == 3 ? "UTF-8" : "ISO-8859-1").replace("\uFEFF", "").replace("\uFFFE", "").split("\0");
                if (p.length > 1 && p[0].equalsIgnoreCase("ITUNESADVISORY")) return value(p[1]);
            }
            at += 10 + n;
        }
        return 0;
    }

    private static int flac(RandomAccessFile f) throws IOException {
        byte[] h = new byte[4];
        for (boolean last = false; !last; ) {
            f.readFully(h);
            int kind = h[0] & 127, n = big(h, 1, 3);
            last = h[0] < 0;
            if (kind != 4) { f.seek(f.getFilePointer() + n); continue; }
            byte[] b = new byte[n];
            f.readFully(b);
            int p = 4 + little(b, 0), count = little(b, p);
            p += 4;
            while (count-- > 0) {
                int len = little(b, p);
                p += 4;
                if (len > 15 && len < 40) {
                    String s = new String(b, p, len, "UTF-8");
                    if (s.toUpperCase(Locale.ROOT).startsWith("ITUNESADVISORY=")) return value(s.substring(15));
                }
                p += len;
            }
            return 0;
        }
        return 0;
    }

    /** Walks moov, udta, meta, ilst, then rtng and the byte inside it. */
    private static int mp4(RandomAccessFile f, long at, long end, int depth) throws IOException {
        String[] way = { "moov", "udta", "meta", "ilst", "rtng", "data" };
        byte[] h = new byte[8];
        while (at + 8 <= end) {
            f.seek(at);
            f.readFully(h);
            long n = big(h, 0, 4) & 0xffffffffL, head = 8;
            if (n == 1) { n = f.readLong(); head = 16; } else if (n == 0) n = end - at;
            if (n < head || at + n > end) return 0;
            if (new String(h, 4, 4, "ISO-8859-1").equals(way[depth])) {
                if (depth == 5) { if (n < head + 9) return 0; f.seek(at + n - 1); return value(String.valueOf(f.read())); }
                return mp4(f, at + head + (depth == 2 ? 4 : 0), at + n, depth + 1);
            }
            at += n;
        }
        return 0;
    }
}
