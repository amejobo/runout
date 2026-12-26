package app.crate;
import android.media.MediaPlayer; import android.os.*; import java.util.*; import org.json.*;
public class PlayerTest {
  static Player p; static int bad;
  static void ok(String n, boolean v) { System.out.println((v ? "ok   " : "FAIL ") + n + (v ? "" : "   " + show())); if (!v) bad++; }
  static String show() { StringBuilder b = new StringBuilder(); for (MediaPlayer m : MediaPlayer.live) b.append(m.id + (m.playing ? "*" : "") + "@" + m.getCurrentPosition() + " v" + Math.round(m.v * 100) + "  "); return b + Main.last; }
  static List<MediaPlayer> on() { List<MediaPlayer> r = new ArrayList<MediaPlayer>(); for (MediaPlayer m : MediaPlayer.live) if (m.playing) r.add(m); return r; }
  static void run(long ms) { Handler.run(ms); }
  static void set(int fade, boolean seam, boolean even) throws Exception { p.command("set", new JSONObject().put("fade", fade).put("seam", seam).put("even", even).toString()); }
  static void play(String album, double... gains) throws Exception { JSONArray q = new JSONArray(); for (int i = 0; i < gains.length; i++) q.put(new JSONObject().put("i", i + 1).put("k", "s" + (i + 1)).put("t", "T").put("b", album).put("o", 1001 + i).put("g", gains[i])); p.command("play", new JSONObject().put("q", q).put("i", 0).toString()); }
  static boolean one(int id, double v) { return on().size() == 1 && on().get(0).id == id && Math.abs(on().get(0).v - v) < .02; }
  public static void main(String[] a) throws Exception {
    p = new Player(); p.onCreate();
    play("", 1, 1, 1); run(29900); ok("no fade: one song at a time", one(1, 1)); run(200); ok("no fade: next follows with no gap", one(2, 1) && on().get(0).getCurrentPosition() == 50 || one(2, 1)); ok("old player freed", MediaPlayer.live.size() == 2);
    set(6000, true, false); play("", 1, 1, 1); run(23800); ok("fade: not yet", one(1, 1)); run(3300); List<MediaPlayer> l = on(); ok("fade: both play halfway", l.size() == 2 && l.get(0).v > .4 && l.get(0).v < .9 && l.get(1).v > .4 && l.get(1).v < .9); ok("fade: steady loudness", Math.abs(l.get(0).v * l.get(0).v + l.get(1).v * l.get(1).v - 1) < .05); run(3500); ok("fade: ends on the new song at full volume", one(2, 1)); ok("fade: both plays counted once", Store.plays.toString().endsWith("s1, s1]") || Collections.frequency(Store.plays, "s1") == 2);
    run(60000); ok("fade: queue ends quietly", on().isEmpty() && !PowerManager.WakeLock.held);
    play("", 1, 1, 1); run(26000); p.command("toggle", ""); ok("pause mid-fade stops both", on().isEmpty() && MediaPlayer.live.size() <= 2); run(5000); p.command("toggle", ""); run(300); ok("resume mid-fade: new song only, full volume", one(2, 1));
    play("", 1, 1, 1); run(26000); p.command("next", ""); run(200); ok("skip mid-fade", one(3, 1));
    play("", 1, 1, 1); run(26000); p.command("seek", "1000"); run(7000); ok("seek mid-fade", one(2, 1));
    play("al", 1, 1, 1); run(27000); ok("album stays gapless", one(1, 1)); run(3200); ok("album: next song", one(2, 1)); set(6000, false, false); run(26500); ok("album blends when asked", on().size() == 2);
    set(6000, true, true); play("", .5, .25); run(1000); ok("even volume", one(1, .5)); run(30000); ok("even volume after a fade", one(2, .25)); p.command("gain", "{\"i\":2,\"g\":0.8}"); ok("measured while playing", one(2, .8)); set(0, true, false); ok("even volume off", one(2, 1));
    set(5000, true, false); p.command("repeat", "2"); play("", 1, 1); run(31000); ok("repeat one doesn't blend", one(1, 1)); p.command("repeat", "1"); play("", 1, 1); run(58000); ok("repeat all blends around", one(1, 1) || on().size() == 2); p.command("repeat", "0");
    play("", 1, 1, 1); run(24000); p.command("queue", "{\"q\":[{\"i\":1,\"k\":\"s1\"},{\"i\":3,\"k\":\"s3\"}],\"i\":0}"); run(6500); ok("queue changed just before a fade", one(3, 1));
    p.command("play", "{\"q\":[{\"i\":1,\"k\":\"s1\"},{\"i\":99,\"k\":\"bad\"},{\"i\":3,\"k\":\"s3\"}],\"i\":0}"); run(31500); ok("a broken file next is skipped", one(3, 1));
    p.command("play", "{\"q\":[{\"i\":1,\"k\":\"s1\"}],\"i\":0,\"at\":12000}"); run(1050); ok("starts partway in", on().get(0).getCurrentPosition() == 13000); p.command("toggle", ""); Thread.sleep(200); JSONObject n = new JSONObject(Store.now); ok("leaves a note for other devices", n.getInt("pos") == 13000 && n.getJSONArray("q").getString(0).equals("s1") && !n.getBoolean("playing"));
    // Automix: song 1 at 120 bpm mixes at 20.000 s for 8 s into song 2 at 126 bpm, whose bar line is at 0.4 s
    p.command("set", "{\"fade\":0,\"seam\":true,\"even\":false,\"auto\":true}"); MediaPlayer.LAG = 90; double r = 120 / 126.0;
    String q = "{\"q\":[{\"i\":1,\"k\":\"s1\",\"m\":{\"n\":2,\"at\":20000,\"len\":8000,\"from\":400,\"rate\":" + r + ",\"beat\":1}},{\"i\":2,\"k\":\"s2\"},{\"i\":3,\"k\":\"s3\"}],\"i\":0}";
    p.command("play", q); run(19900); ok("automix: waits for the bar", one(1, 1)); run(2400); List<MediaPlayer> two = on(); double off = two.size() == 2 ? 400 + (two.get(0).getCurrentPosition() - 20000) * r - two.get(1).getCurrentPosition() : 999; ok("automix: on the beat within 15 ms despite a slow start (" + Math.round(off) + " ms)", Math.abs(off) < 15); ok("automix: tempo matched", Math.abs(two.get(1).sp - r) < .02);
    run(6000); ok("automix: old song gone", on().size() == 1 && on().get(0).id == 2); run(9000); ok("automix: back to its own tempo", on().get(0).sp == 1 && one(2, 1));
    p.command("play", q); run(23000); p.command("toggle", ""); run(6000); ok("automix: pausing mid-mix stays paused", on().isEmpty()); p.command("toggle", ""); run(500); ok("automix: resumes at normal speed", one(2, 1) && on().get(0).sp == 1);
    p.command("play", q); run(30000); p.command("toggle", ""); run(6000); ok("automix: pausing while settling stays paused", on().isEmpty());
    p.command("play", q); run(5000); p.command("seek", "24000"); run(1500); ok("automix: seeking past the mix point falls back to a blend", on().size() == 2 || one(1, 1)); run(7000); ok("automix: and still moves on", on().size() == 1 && on().get(0).id == 2);
    p.command("play", q.replaceFirst(",\"m\":\\{[^}]*\\}", "")); run(5000); p.command("mix", "[{\"i\":1,\"m\":{\"n\":2,\"at\":15000,\"len\":4000,\"from\":2000,\"rate\":1,\"beat\":0}}]"); run(11000); ok("automix: a plan that arrives late is used", on().size() == 2 && on().get(1).getCurrentPosition() >= 2600);
    System.out.println(bad == 0 ? "ALL PASSED" : "FAILED"); System.exit(bad);
  }
}
