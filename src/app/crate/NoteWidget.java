package app.crate;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.view.View;
import android.widget.RemoteViews;
import java.io.File;
import org.json.JSONObject;

/** A liner note on the Home Screen: the one that's pinned, or the newest from a friend, or the newest of your own. */
public class NoteWidget extends AppWidgetProvider {
    @Override public void onUpdate(Context c, AppWidgetManager m, int[] ids) { draw(c); }

    /** The page decides which note to show and hands it over; it's kept so the widget works with Runout closed. */
    static void set(Context c, String json) {
        if (json.equals(Store.prefs(c).getString("widget", ""))) return;
        Store.prefs(c).edit().putString("widget", json).commit();
        draw(c);
    }

    private static void draw(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        ComponentName me = new ComponentName(c, NoteWidget.class);
        if (m == null || m.getAppWidgetIds(me).length == 0) return;
        JSONObject o;
        try { o = new JSONObject(Store.prefs(c).getString("widget", "{}")); } catch (Exception e) { o = new JSONObject(); }
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.note_widget);
        v.setTextViewText(R.id.text, o.optString("text", "Your liner notes show up here. Write one in Runout, or share one from a friend to it."));
        v.setTextViewText(R.id.song, o.optString("song"));
        v.setTextViewText(R.id.from, o.optString("from"));
        Bitmap b = null;
        try {
            File f = o.has("cover") ? Art.file(c, o.optString("cover")) : null;
            BitmapFactory.Options s = new BitmapFactory.Options();
            s.inSampleSize = 4; // widgets have a small memory allowance
            if (f != null) b = BitmapFactory.decodeFile(f.getPath(), s);
        } catch (Exception e) { android.util.Log.w("Runout", "widget", e); }
        v.setViewVisibility(R.id.art, b == null ? View.GONE : View.VISIBLE);
        if (b != null) v.setImageViewBitmap(R.id.art, b);
        v.setOnClickPendingIntent(R.id.root, PendingIntent.getActivity(c, 1, new Intent(c, Main.class), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        m.updateAppWidget(me, v);
    }
}
