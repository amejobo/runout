package app.crate;

import android.content.ContentUris;
import android.content.Context;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.media.MediaMetadataRetriever;
import android.net.Uri;
import android.provider.MediaStore;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.util.Locale;

/** Cover art: embedded in the file first, then an image in the same folder. Cached as JPEG. */
final class Art {
    static final int SIZE = 800;

    /** name is "songId-modified", or "c" and a hash for a cover someone chose or Runout found. Null means no art. */
    static File file(Context c, String name) throws IOException {
        if (name.matches("c[0-9a-f]{16}")) {
            File s = new File(Store.shared(), "covers/" + name + ".jpg");
            if (!s.isFile()) s = new File(c.getFilesDir(), "covers/" + name + ".jpg");
            if (!s.isFile()) s = new File(Store.waiting(c), name + ".jpg");
            return s.isFile() ? s : null;
        }
        if (!name.matches("\\d+-\\d+")) return null;
        File dir = new File(c.getCacheDir(), "art");
        dir.mkdirs();
        File f = new File(dir, name + ".jpg");
        if (!f.exists()) {
            Bitmap b = null;
            try { b = load(c, Long.parseLong(name.substring(0, name.indexOf('-')))); }
            catch (Throwable e) { android.util.Log.w("Runout", "art " + name, e); }
            File t = File.createTempFile("art", ".tmp", dir);
            FileOutputStream o = new FileOutputStream(t);
            try { if (b != null) b.compress(Bitmap.CompressFormat.JPEG, 88, o); } finally { o.close(); }
            t.renameTo(f); // an empty file remembers "no art"
        }
        return f.length() == 0 ? null : f;
    }

    private static Bitmap load(Context c, long id) throws Exception {
        Uri uri = ContentUris.withAppendedId(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, id);
        byte[] raw = null;
        MediaMetadataRetriever m = new MediaMetadataRetriever();
        try { m.setDataSource(c, uri); raw = m.getEmbeddedPicture(); }
        catch (RuntimeException e) { /* unreadable tags: try the folder */ }
        finally { try { m.release(); } catch (Exception e) { /* nothing to free */ } }
        if (raw != null) {
            BitmapFactory.Options o = new BitmapFactory.Options();
            o.inJustDecodeBounds = true;
            BitmapFactory.decodeByteArray(raw, 0, raw.length, o);
            Bitmap b = BitmapFactory.decodeByteArray(raw, 0, raw.length, sample(o));
            if (b != null) return fit(b);
        }
        String path = null;
        Cursor q = c.getContentResolver().query(uri, new String[]{ "_data" }, null, null, null);
        if (q != null) try { if (q.moveToFirst()) path = q.getString(0); } finally { q.close(); }
        if (path == null) return null;
        File best = null; int rank = 9;
        File[] fs = new File(path).getParentFile().listFiles();
        if (fs != null) for (File f : fs) {
            String n = f.getName().toLowerCase(Locale.ROOT);
            int r = n.matches("cover\\.(jpe?g|png|webp)") ? 0 : n.matches("folder\\.(jpe?g|png|webp)") ? 1
                : n.matches("(front|album|albumart.*)\\.(jpe?g|png|webp)") ? 2 : 9;
            if (r < rank) { rank = r; best = f; }
        }
        if (best == null) return null;
        BitmapFactory.Options o = new BitmapFactory.Options();
        o.inJustDecodeBounds = true;
        BitmapFactory.decodeFile(best.getPath(), o);
        Bitmap b = BitmapFactory.decodeFile(best.getPath(), sample(o));
        return b == null ? null : fit(b);
    }

    private static BitmapFactory.Options sample(BitmapFactory.Options o) {
        int s = 1, side = Math.min(o.outWidth, o.outHeight);
        while (side / (s * 2) >= SIZE) s *= 2;
        BitmapFactory.Options r = new BitmapFactory.Options();
        r.inSampleSize = s;
        return r;
    }

    private static Bitmap fit(Bitmap b) {
        int side = Math.max(b.getWidth(), b.getHeight());
        if (side <= SIZE) return b;
        float k = SIZE / (float) side;
        return Bitmap.createScaledBitmap(b, Math.max(1, Math.round(b.getWidth() * k)), Math.max(1, Math.round(b.getHeight() * k)), true);
    }
}
