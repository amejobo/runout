package app.crate;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
import android.provider.Settings;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.InputStream;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONObject;

/** Hosts the interface. The page is served from a private in-app address; nothing touches the network. */
public class Main extends Activity {
    static final String HOST = "crate.local";
    static volatile WebView web;
    private WebView mine;
    private ValueCallback<Uri[]> picking;
    private final ExecutorService io = Executors.newSingleThreadExecutor();

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        Library.only = Store.prefs(this).getBoolean("only", false);
        WebView w = new WebView(this);
        android.content.SharedPreferences look = Store.prefs(this);
        frame(w, look.getInt("bar", 0xFF12262B), look.getInt("foot", 0xFF0D1D21), look.getBoolean("pale", false)); // the theme it was left in
        w.setOverScrollMode(android.view.View.OVER_SCROLL_NEVER);
        w.getSettings().setJavaScriptEnabled(true);
        w.getSettings().setDomStorageEnabled(true);
        w.getSettings().setAllowFileAccess(false);
        w.getSettings().setAllowContentAccess(false);
        w.addJavascriptInterface(new Bridge(), "Native");
        w.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                return serve(r.getUrl());
            }
            @Override public boolean shouldOverrideUrlLoading(WebView v, String url) {
                return !HOST.equals(Uri.parse(url).getHost());
            }
        });
        w.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (picking != null) picking.onReceiveValue(null);
                picking = cb;
                Intent i = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("image/*");
                try { startActivityForResult(Intent.createChooser(i, "Choose a picture"), 2); }
                catch (android.content.ActivityNotFoundException e) { picking = null; return false; }
                return true;
            }
        });
        setContentView(w);
        web = mine = w;
        startService(new Intent(this, Player.class));
        receive(getIntent()); lit(getIntent());
        w.loadUrl("https://" + HOST + "/index.html");
    }

    private static volatile String incoming = "";

    @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); setIntent(i); receive(i); lit(i); }

    /** While an alarm rings, its clock shows over the lock screen. It's all that can be reached from there. */
    private void lit(Intent i) {
        int f = 0x00080000 /* show when locked */ | 0x00200000 /* turn the screen on */ | android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON;
        if (i != null && "alarm".equals(i.getAction()) && !Player.rings().isEmpty()) { getWindow().addFlags(f); js("app.alarm()"); }
        else getWindow().clearFlags(f);
    }

    /** Text shared to Runout from another app: a friend's playlist, note or invitation. */
    private void receive(Intent i) {
        if (i == null || !Intent.ACTION_SEND.equals(i.getAction())) return;
        String t = i.getStringExtra(Intent.EXTRA_TEXT);
        if (t == null || t.length() > 2000000) return;
        incoming = t;
        i.setAction(Intent.ACTION_MAIN); // once is enough, even if the screen is rebuilt
        js("app.incoming()");
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        if (request != 2 || picking == null) return;
        Uri u = result == RESULT_OK && data != null ? data.getData() : null;
        picking.onReceiveValue(u == null ? null : new Uri[]{ u });
        picking = null;
    }

    @Override protected void onResume() {
        super.onResume();
        js("app.resumed()");
        if (allowed()) io.execute(new Runnable() { @Override public void run() { // songs a sync tool may have added
            Library.scanNew(Main.this, true, new Runnable() { @Override public void run() { js("app.resumed()"); } });
        }});
    }

    @Override public void onBackPressed() {
        if (web == null) { moveTaskToBack(true); return; }
        web.evaluateJavascript("window.app?app.back():false", new ValueCallback<String>() {
            @Override public void onReceiveValue(String v) { if (!"true".equals(v)) moveTaskToBack(true); }
        });
    }

    @Override protected void onDestroy() {
        WebView w = mine; if (web == w) web = null;
        if (w != null) w.destroy();
        io.shutdown();
        super.onDestroy();
    }

    @Override public void onRequestPermissionsResult(int c, String[] p, int[] g) { js("app.permission()"); }

    /** Runs a call in the page, on the UI thread, if the page is there. */
    static void js(final String code) {
        final WebView w = web;
        if (w == null) return;
        w.post(new Runnable() { @Override public void run() {
            if (web != null) web.evaluateJavascript("window.app&&(" + code + ")", null);
        }});
    }

    boolean allowed() {
        return checkSelfPermission(Manifest.permission.READ_EXTERNAL_STORAGE) == PackageManager.PERMISSION_GRANTED;
    }

    private WebResourceResponse serve(Uri u) {
        if (!HOST.equals(u.getHost())) return text(403, "Blocked", "text/plain", "");
        String p = u.getPath();
        try {
            if (p.startsWith("/art/")) {
                File f = Art.file(this, p.substring(5));
                if (f == null) return text(404, "Not Found", "text/plain", "");
                return ok("image/jpeg", new FileInputStream(f), "max-age=31536000");
            }
            if (p.equals("/api/library")) return json(allowed() ? Library.query(this) : "{\"denied\":true}");
            if (p.equals("/api/data")) return json(Store.readAll(this));
            if (p.startsWith("/api/shared/")) return json(Store.readDir(p.substring(12)));
            if (p.matches("/audio/\\d+")) // only for measuring loudness; playing is Player's job
                return ok("application/octet-stream", getContentResolver().openInputStream(android.content.ContentUris.withAppendedId(
                    android.provider.MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, Long.parseLong(p.substring(7)))), "no-store");
            if (p.equals("/api/lyrics")) return json(Store.lyrics(String.valueOf(u.getQueryParameter("k"))));
            if (p.equals("/net") || p.equals("/pic")) // the page asked to look something up
                return ok("text/plain", new Net(this, String.valueOf(u.getQueryParameter("u")), p.equals("/pic")), "no-store");
            if (p.equals("/big")) { // a model for translating lyrics
                InputStream in = Net.large(String.valueOf(u.getQueryParameter("u")));
                return in == null ? text(404, "Not Found", "text/plain", "") : ok("application/octet-stream", in, "no-store");
            }
            if (p.equals("/api/player")) return json(Player.snapshot(this));
            String name = p.equals("/") ? "index.html" : p.substring(1);
            String type = name.endsWith(".html") ? "text/html" : name.endsWith(".js") ? "text/javascript"
                : name.endsWith(".css") ? "text/css" : name.endsWith(".woff2") ? "font/woff2" : "application/octet-stream";
            return ok(type, getAssets().open(name), "no-cache");
        } catch (Throwable e) {
            android.util.Log.e("Runout", "serve " + p, e);
            return text(404, "Not Found", "text/plain", String.valueOf(e));
        }
    }

    private static WebResourceResponse json(String s) { return text(200, "OK", "application/json", s); }

    private static WebResourceResponse text(int code, String why, String type, String s) {
        Map<String, String> h = new HashMap<String, String>();
        h.put("Cache-Control", "no-store");
        byte[] b;
        try { b = s.getBytes("UTF-8"); } catch (java.io.UnsupportedEncodingException e) { b = new byte[0]; }
        return new WebResourceResponse(type, "utf-8", code, why, h, new ByteArrayInputStream(b));
    }

    private static WebResourceResponse ok(String type, InputStream in, String cache) {
        Map<String, String> h = new HashMap<String, String>();
        h.put("Cache-Control", cache);
        return new WebResourceResponse(type, type.startsWith("text/") ? "utf-8" : null, 200, "OK", h, in);
    }

    /** The strips above and below the page follow its theme. */
    private void frame(WebView w, int bar, int foot, boolean pale) {
        w.setBackgroundColor(bar);
        getWindow().setBackgroundDrawable(new android.graphics.drawable.ColorDrawable(bar));
        getWindow().setStatusBarColor(bar);
        getWindow().setNavigationBarColor(foot);
        getWindow().getDecorView().setSystemUiVisibility(pale ? android.view.View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | 16 /* and the bar below */ : 0);
    }

    /** What the page can ask the phone to do. Called on a WebView thread. */
    class Bridge {
        @JavascriptInterface public void askPermission() {
            runOnUiThread(new Runnable() { @Override public void run() {
                requestPermissions(new String[]{ Manifest.permission.READ_EXTERNAL_STORAGE,
                    Manifest.permission.WRITE_EXTERNAL_STORAGE }, 1);
            }});
        }
        @JavascriptInterface public void openSettings() {
            startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName())));
        }
        @JavascriptInterface public void save(final String json) {
            io.execute(new Runnable() { @Override public void run() {
                final boolean shared = Store.write(Main.this, json);
                js("app.saved(" + shared + ")");
            }});
        }
        @JavascriptInterface public void rescan() {
            io.execute(new Runnable() { @Override public void run() {
                Library.scanNew(Main.this, false, new Runnable() { @Override public void run() { js("app.rescanned()"); } });
            }});
        }
        /** Use only Runout's own folder, or everything on the phone. */
        @JavascriptInterface public void only(final boolean on) {
            io.execute(new Runnable() { @Override public void run() {
                boolean ok = Library.setOnly(Main.this, on);
                js("app.switched(" + ok + ")");
                if (ok) Library.scanNew(Main.this, true, new Runnable() { @Override public void run() { js("app.resumed()"); } });
            }});
        }
        /** play, queue, toggle, next, prev, jump, seek, repeat, sleep */
        @JavascriptInterface public void player(final String cmd, final String arg) {
            Player.run(Main.this, new Player.Task() { @Override public void run(Player p) { p.command(cmd, arg); } });
        }
        @JavascriptInterface public void own(final String name, final String text, final String month) {
            io.execute(new Runnable() { @Override public void run() { Store.writeOwn(Main.this, name, text, month.isEmpty() ? null : month); } });
        }
        /** Saves a picture where the gallery shows it, then offers to share it. */
        @JavascriptInterface public void savePicture(String b64, String name) {
            try {
                File d = new File(android.os.Environment.getExternalStoragePublicDirectory(android.os.Environment.DIRECTORY_PICTURES), "Runout");
                if (!d.isDirectory() && !d.mkdirs()) throw new java.io.IOException("mkdir " + d);
                File f = new File(d, name + " " + System.currentTimeMillis() / 1000 + ".png");
                java.io.FileOutputStream o = new java.io.FileOutputStream(f);
                try { o.write(android.util.Base64.decode(b64, android.util.Base64.DEFAULT)); } finally { o.close(); }
                android.media.MediaScannerConnection.scanFile(getApplicationContext(), new String[]{ f.getPath() }, new String[]{ "image/png" },
                    new android.media.MediaScannerConnection.OnScanCompletedListener() { @Override public void onScanCompleted(String p, Uri u) {
                        if (u == null) { js("toast('Saved in Pictures')"); return; }
                        final Intent i = new Intent(Intent.ACTION_SEND).setType("image/png").putExtra(Intent.EXTRA_STREAM, u).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                        runOnUiThread(new Runnable() { @Override public void run() { startActivity(Intent.createChooser(i, "Share picture")); } });
                    }});
            } catch (Exception e) { android.util.Log.e("Runout", "picture", e); js("toast('Couldn’t save the picture')"); }
        }
        @JavascriptInterface public void shareText(String t) { startActivity(Intent.createChooser(new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, t), "Send playlist")); }
        @JavascriptInterface public void tint(String bar, String foot, final boolean pale) {
            final int a, b;
            try { a = android.graphics.Color.parseColor(bar); b = android.graphics.Color.parseColor(foot); } catch (IllegalArgumentException e) { return; }
            Store.prefs(Main.this).edit().putInt("bar", a).putInt("foot", b).putBoolean("pale", pale).apply();
            runOnUiThread(new Runnable() { @Override public void run() { if (mine != null) frame(mine, a, b, pale); } });
        }
        @JavascriptInterface public void update(final String url, final String sha, final int size) {
            new Thread(new Runnable() { @Override public void run() { Updater.fetch(Main.this, url, sha, size); } }).start(); // not on io: saving mustn't wait for a download
        }
        @JavascriptInterface public String musicFolder() { return Library.own(); }
        @JavascriptInterface public String alarms() { return Alarm.all(Main.this); }
        @JavascriptInterface public void setAlarms(final String json) { io.execute(new Runnable() { @Override public void run() { Alarm.set(Main.this, json); } }); }
        @JavascriptInterface public String ringing() { return Player.rings(); }
        @JavascriptInterface public void dark() { runOnUiThread(new Runnable() { @Override public void run() { lit(null); } }); }
        @JavascriptInterface public void alarmDone(final String how) {
            Player.run(Main.this, new Player.Task() { @Override public void run(Player p) { p.settleAlarm(how); } });
        }
        @JavascriptInterface public String takeIncoming() { String t = incoming; incoming = ""; return t; }
        @JavascriptInterface public void widget(final String json) { io.execute(new Runnable() { @Override public void run() { NoteWidget.set(Main.this, json); } }); }
        @JavascriptInterface public String addCover(String b64) { return Store.addCover(Main.this, b64); }
        @JavascriptInterface public boolean keepCovers(String names) { return Store.keepCovers(Main.this, names); }
        @JavascriptInterface public boolean saveLyrics(String key, String json) { return Store.saveLyrics(key, json); }
        @JavascriptInterface public String takePlays() { return Store.takePlays(Main.this); }
        @JavascriptInterface public String device() { return Store.device(Main.this); }
    }
}
