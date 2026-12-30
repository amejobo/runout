package app.crate;

import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInstaller;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;

/**
 * Installs a new version from this project's releases on GitHub, once the person has asked for it. The file has to match the
 * fingerprint GitHub gives, and Android itself refuses one that isn't signed with the same key. Android always asks before installing.
 */
public final class Updater extends BroadcastReceiver {
    private static volatile boolean busy;

    private static void say(String state, double p) { Main.js("app.update({state:'" + state + "',p:" + p + "})"); }

    static void fetch(Context c, String url, String sha, int size) {
        if (busy) return;
        if (!url.startsWith("https://github.com/amejobo/runout/releases/download/") || url.contains("..") || !url.endsWith("/Runout.apk") || size <= 0 || size > 80 << 20) { say("failed", 0); return; }
        busy = true;
        PackageInstaller inst = c.getPackageManager().getPackageInstaller();
        int id = -1;
        try {
            for (PackageInstaller.SessionInfo old : inst.getMySessions()) inst.abandonSession(old.getSessionId());
            PackageInstaller.SessionParams o = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
            o.setAppPackageName(c.getPackageName());
            o.setSize(size);
            id = inst.createSession(o);
            PackageInstaller.Session s = inst.openSession(id);
            try {
                HttpURLConnection h = (HttpURLConnection) new URL(url).openConnection();
                h.setConnectTimeout(15000);
                h.setReadTimeout(30000);
                if (h.getResponseCode() != 200) throw new IOException("status " + h.getResponseCode());
                MessageDigest d = MessageDigest.getInstance("SHA-256");
                InputStream in = h.getInputStream();
                OutputStream out = s.openWrite("runout", 0, size);
                byte[] b = new byte[65536];
                int have = 0, told = 0;
                for (int n; (n = in.read(b)) > 0; ) {
                    have += n;
                    if (have > size) throw new IOException("too long");
                    d.update(b, 0, n);
                    out.write(b, 0, n);
                    if (have - told > size / 50) { told = have; say("getting", have / (double) size); }
                }
                s.fsync(out);
                out.close();
                in.close();
                StringBuilder x = new StringBuilder();
                for (byte y : d.digest()) x.append(String.format("%02x", y));
                if (have != size || !x.toString().equals(sha)) throw new IOException("not the file GitHub described");
                int flags = PendingIntent.FLAG_UPDATE_CURRENT | (android.os.Build.VERSION.SDK_INT >= 31 ? 0x02000000 : 0); // Android fills in the answer
                s.commit(PendingIntent.getBroadcast(c, id, new Intent(c, Updater.class), flags).getIntentSender());
                say("installing", 1);
            } finally { s.close(); }
        } catch (Exception e) {
            android.util.Log.w("Runout", "update", e);
            if (id >= 0) try { inst.abandonSession(id); } catch (RuntimeException x) { /* already gone */ }
            say("failed", 0);
        } finally { busy = false; }
    }

    @Override public void onReceive(Context c, Intent i) {
        int s = i.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
        if (s == PackageInstaller.STATUS_PENDING_USER_ACTION) {
            Intent ask = i.getParcelableExtra(Intent.EXTRA_INTENT);
            if (ask != null) c.startActivity(ask.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        } else if (s != PackageInstaller.STATUS_SUCCESS) {
            android.util.Log.w("Runout", "update: " + i.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE));
            say(s == PackageInstaller.STATUS_FAILURE_ABORTED ? "no" : "failed", 0);
        }
    }
}
