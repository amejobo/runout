// Runout's own window on Windows. It starts runout.py with the Python that comes with it and shows its page
// in WebView2, the web view that comes with Windows. Written for the C# compiler that's part of Windows.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: System.Reflection.AssemblyTitle("Runout")]
[assembly: System.Reflection.AssemblyProduct("Runout")]
[assembly: System.Reflection.AssemblyVersion(Build.Version)]
[assembly: System.Runtime.Versioning.TargetFramework(".NETFramework,Version=v4.7.2")]

static class Program {
    public static EventWaitHandle Show, Quit;

    [DllImport("shell32.dll", CharSet = CharSet.Unicode)] static extern int SetCurrentProcessExplicitAppUserModelID(string id);
    [DllImport("user32.dll")] static extern bool AllowSetForegroundWindow(int pid);

    [STAThread]
    static int Main(string[] args) {
        bool first, quit = Array.IndexOf(args, "--quit") >= 0;
        Show = new EventWaitHandle(false, EventResetMode.AutoReset, @"Local\Runout-show");
        Quit = new EventWaitHandle(false, EventResetMode.AutoReset, @"Local\Runout-quit");
        using (Mutex one = new Mutex(false, @"Local\Runout-app")) {
            first = Take(one, 0);
            if (!first) {  // already open: bring that one forward, or for the installer, close it
                AllowSetForegroundWindow(-1);
                (quit ? Quit : Show).Set();
                if (quit && Take(one, 15000)) one.ReleaseMutex();
                return 0;
            }
            if (!quit) {
                Quit.Reset();
                SetCurrentProcessExplicitAppUserModelID("app.runout.windows");
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                Application.Run(new Player());
            }
            one.ReleaseMutex();
        }
        return 0;
    }

    static bool Take(Mutex m, int ms) { try { return m.WaitOne(ms); } catch (AbandonedMutexException) { return true; } }
}

class Player : Form {
    readonly string dir = AppDomain.CurrentDomain.BaseDirectory;
    readonly string data = Environment.GetEnvironmentVariable("CRATE_DATA") ?? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Runout");
    readonly WebView2 web = new WebView2();
    readonly NotifyIcon tray = new NotifyIcon();
    string home;
    int port, tries;
    bool leaving, told, playing;
    FormWindowState before = FormWindowState.Normal, was;
    bool mini; Rectangle full, small; Size least;

    [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr w, int what, ref int value, int size);

    public Player() {
        Text = "Runout";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        BackColor = Color.FromArgb(13, 29, 33);
        AutoScaleMode = AutoScaleMode.Dpi;
        float k = DeviceDpi / 96f;
        MinimumSize = new Size((int)(640 * k), (int)(500 * k));
        StartPosition = FormStartPosition.CenterScreen;
        Rectangle room = Screen.PrimaryScreen.WorkingArea;
        Size = new Size(Math.Min((int)(1240 * k), room.Width), Math.Min((int)(820 * k), room.Height));
        Remembered();
        web.Dock = DockStyle.Fill;
        web.DefaultBackgroundColor = BackColor;
        Controls.Add(web);

        ContextMenuStrip menu = new ContextMenuStrip();
        menu.Items.Add("Open Runout", null, delegate { Front(); });
        menu.Items.Add("Play or pause", null, delegate { Js("cur() && ACT.toggle(); 0"); });
        menu.Items.Add("Next song", null, delegate { Js("ACT.next(); 0"); });
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add("Quit", null, delegate { Finish(); });
        tray.Icon = Icon;
        tray.Text = "Runout";
        tray.ContextMenuStrip = menu;
        tray.MouseClick += delegate(object s, MouseEventArgs e) { if (e.Button == MouseButtons.Left) Front(); };

        Listen(Program.Show, delegate { Front(); });
        Listen(Program.Quit, delegate { Finish(); });
    }

    void Listen(EventWaitHandle h, MethodInvoker run) {
        Thread t = new Thread(delegate() { while (true) { h.WaitOne(); try { if (IsHandleCreated) BeginInvoke(run); } catch (InvalidOperationException) { return; } } });
        t.IsBackground = true;
        t.Start();
    }

    protected override void OnHandleCreated(EventArgs e) {
        base.OnHandleCreated(e);
        string left = null;
        try { left = File.ReadAllText(Path.Combine(data, "tint.txt")); } catch (Exception) { }
        if (!Tint(left)) Tint("#0d1d21:0");
    }

    // The title bar follows the theme: dark or light, and on Windows 11 in its own color. "#rrggbb:1", 1 for a light one.
    bool Tint(string s) {
        int c;
        if (s == null || s.Length != 9 || s[0] != '#' || !int.TryParse(s.Substring(1, 6), System.Globalization.NumberStyles.HexNumber, null, out c)) return false;
        int dark = s[8] == '1' ? 0 : 1, ink = (c & 255) << 16 | c & 0xFF00 | c >> 16;
        DwmSetWindowAttribute(Handle, 20, ref dark, 4);
        DwmSetWindowAttribute(Handle, 35, ref ink, 4);
        BackColor = Color.FromArgb(c >> 16, c >> 8 & 255, c & 255);
        web.DefaultBackgroundColor = BackColor;
        return true;
    }

    protected override async void OnLoad(EventArgs e) {
        base.OnLoad(e);
        try {
            if (!await Task.Run(() => Serve())) { Sorry("Runout couldn’t start", "Restart your computer and try again. Details are in log.txt, in " + data + "."); return; }
            string flags = "--autoplay-policy=no-user-gesture-required"      // the next song starts by itself
                + " --disable-background-timer-throttling --disable-renderer-backgrounding --disable-backgrounding-occluded-windows"  // and on time, with the window out of sight
                + " --disable-features=CalculateNativeWinOcclusion";
            string debug = Environment.GetEnvironmentVariable("RUNOUT_DEBUG_PORT");  // for the self-test
            if (!string.IsNullOrEmpty(debug)) flags += " --remote-debugging-port=" + int.Parse(debug);
            CoreWebView2Environment env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(data, "window"), new CoreWebView2EnvironmentOptions(flags));
            await web.EnsureCoreWebView2Async(env);
        } catch (WebView2RuntimeNotFoundException) {
            Process.Start("https://developer.microsoft.com/microsoft-edge/webview2/consumer/");
            Sorry("Runout needs Microsoft’s WebView2", "It usually comes with Windows. Install it from the page that just opened, then open Runout again.");
            return;
        } catch (Exception x) {
            Sorry("Runout couldn’t open its window", x.Message);
            return;
        }
        CoreWebView2 c = web.CoreWebView2;
        c.Settings.AreBrowserAcceleratorKeysEnabled = false;  // no reload or print
        c.Settings.IsStatusBarEnabled = false;
        c.Settings.IsZoomControlEnabled = false;
        c.Settings.AreDevToolsEnabled = !string.IsNullOrEmpty(Environment.GetEnvironmentVariable("RUNOUT_DEBUG_PORT"));
        c.ContextMenuRequested += delegate(object s, CoreWebView2ContextMenuRequestedEventArgs a) { a.Handled = !a.ContextMenuTarget.IsEditable; };
        c.NavigationStarting += delegate(object s, CoreWebView2NavigationStartingEventArgs a) { if (!a.Uri.StartsWith(home)) { a.Cancel = true; Outside(a.Uri); } };
        c.NewWindowRequested += delegate(object s, CoreWebView2NewWindowRequestedEventArgs a) { a.Handled = true; Outside(a.Uri); };
        c.NavigationCompleted += Loaded;
        c.ProcessFailed += delegate(object s, CoreWebView2ProcessFailedEventArgs a) {
            if (a.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited || a.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessUnresponsive) { playing = false; c.Navigate(home); }
        };
        c.WebMessageReceived += Asked;
        c.Navigate(home);
    }

    async void Loaded(object s, CoreWebView2NavigationCompletedEventArgs a) {
        if (a.IsSuccess) { tries = 0; return; }
        if (a.WebErrorStatus == CoreWebView2WebErrorStatus.OperationCanceled) return;
        if (++tries > 5) { Sorry("Runout couldn’t start", "Restart your computer and try again. Details are in log.txt, in " + data + "."); return; }
        await Task.Delay(1000);
        await Task.Run(() => Serve());
        if (!leaving) web.CoreWebView2.Navigate(home);
    }

    // Only Runout's own page opens in this window; anything else goes to your browser.
    static void Outside(string uri) { if (uri.StartsWith("http://") || uri.StartsWith("https://")) try { Process.Start(uri); } catch (Exception) { } }

    // The page says whether a song is playing, and can ask one thing: let someone choose a folder.
    void Asked(object s, CoreWebView2WebMessageReceivedEventArgs a) {
        if (!a.Source.StartsWith(home)) return;
        string said = a.WebMessageAsJson;
        if (said == "\"playing\"" || said == "\"quiet\"") { playing = said == "\"playing\""; return; }
        if (said.StartsWith("\"tint:")) { string t = said.Substring(6).TrimEnd('"'); if (Tint(t)) try { File.WriteAllText(Path.Combine(data, "tint.txt"), t); } catch (Exception) { } return; }
        if (said == "\"mini:1\"" || said == "\"mini:0\"") { bool on = said == "\"mini:1\""; BeginInvoke((MethodInvoker)delegate { Shrink(on); }); return; }
        if (said != "\"pick\"") return;
        BeginInvoke((MethodInvoker)delegate {  // not inside the web view's own call, which a dialog would hold up
            string got = Folders.Pick(Handle);
            web.CoreWebView2.PostWebMessageAsJson("{\"picked\":" + (got == null ? "null" : Quote(got)) + "}");
        });
    }

    // The mini player is this same window, made small and kept above the others.
    void Shrink(bool on) {
        if (on == mini) return;
        if (on) {
            was = WindowState; full = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds; least = MinimumSize;
            WindowState = FormWindowState.Normal;
            float k = DeviceDpi / 96f; Rectangle room = Screen.FromControl(this).WorkingArea;
            MinimumSize = new Size((int)(300 * k), (int)(130 * k));
            if (small.IsEmpty) { Size s = new Size((int)(400 * k), (int)(172 * k)); small = new Rectangle(room.Right - s.Width - 16, room.Bottom - s.Height - 16, s.Width, s.Height); }
            Bounds = small; MaximizeBox = false; TopMost = true; mini = true;
        } else {
            small = Bounds; mini = false; TopMost = false; MaximizeBox = true;
            Bounds = full; MinimumSize = least; WindowState = was == FormWindowState.Minimized ? FormWindowState.Normal : was;
        }
    }

    static string Quote(string s) {
        StringBuilder b = new StringBuilder("\"");
        foreach (char ch in s) if (ch < ' ' || ch == '"' || ch == '\\' || ch > '~') b.AppendFormat("\\u{0:x4}", (int)ch); else b.Append(ch);
        return b.Append('"').ToString();
    }

    void Js(string code) { if (web.CoreWebView2 != null) web.ExecuteScriptAsync(code); }

    void Sorry(string what, string why) {
        MessageBox.Show(this, why, what, MessageBoxButtons.OK, MessageBoxIcon.Warning);
        Finish();
    }

    // ---- the server behind the page

    string Hello(int p) {
        try {
            HttpWebRequest r = (HttpWebRequest)WebRequest.Create("http://127.0.0.1:" + p + "/api/hello");
            r.Timeout = 2000; r.Proxy = null;
            using (WebResponse w = r.GetResponse()) using (StreamReader t = new StreamReader(w.GetResponseStream())) {
                Match m = Regex.Match(t.ReadToEnd(), "\"crate\": *\"([^\"]*)\"");
                return m.Success ? m.Groups[1].Value : null;
            }
        } catch (WebException) { return null; } catch (IOException) { return null; }
    }

    void Retire(int p) {
        try {
            HttpWebRequest r = (HttpWebRequest)WebRequest.Create("http://127.0.0.1:" + p + "/api/quit");
            r.Method = "POST"; r.ContentLength = 0; r.Timeout = 3000; r.Proxy = null; r.Headers["X-Crate"] = "1";
            r.GetResponse().Close();
        } catch (WebException) { }
    }

    static bool Free(int p) {
        TcpListener l = new TcpListener(IPAddress.Loopback, p);
        l.ExclusiveAddressUse = true;
        try { l.Start(); l.Stop(); return true; } catch (SocketException) { return false; }
    }

    bool Serve() {
        if (port != 0 && Hello(port) == Build.Version) return true;
        foreach (int p in new int[] { 47113, 27113, 17113 }) {  // Windows sometimes keeps a range of these for itself
            string v = Hello(p);
            if (v != null) { Retire(p); for (int i = 0; i < 40 && !Free(p); i++) Thread.Sleep(100); }
            if (!Free(p)) continue;
            ProcessStartInfo s = new ProcessStartInfo(Path.Combine(dir, @"python\pythonw.exe"), "\"" + Path.Combine(dir, @"app\runout.py") + "\" serve");
            s.UseShellExecute = false; s.CreateNoWindow = true; s.WorkingDirectory = dir;
            s.EnvironmentVariables["CRATE_PORT"] = p.ToString();
            s.EnvironmentVariables["CRATE_DATA"] = data;
            Process made = Process.Start(s);
            for (int i = 0; i < 120 && !made.HasExited; i++) {
                if (Hello(p) != null) { port = p; home = "http://127.0.0.1:" + p + "/"; return true; }
                Thread.Sleep(250);
            }
        }
        return false;
    }

    // ---- closing the window while a song plays keeps it going, with an icon by the clock

    protected override void OnFormClosing(FormClosingEventArgs e) {
        base.OnFormClosing(e);
        if (!leaving && e.CloseReason == CloseReason.UserClosing && playing) {
            e.Cancel = true;
            Remember();
            before = WindowState;
            tray.Visible = true;
            Hide();
            if (!told) { told = true; tray.ShowBalloonTip(5000, "Still playing", "Runout is by the clock. Right-click it to quit.", ToolTipIcon.None); }
            return;
        }
        if (Visible) Remember();
        leaving = true;
        tray.Visible = false;
        if (port != 0) Retire(port);
    }

    void Front() {
        tray.Visible = false;
        Show();
        WindowState = WindowState == FormWindowState.Minimized ? (before == FormWindowState.Minimized ? FormWindowState.Normal : before) : WindowState;
        Activate();
    }

    void Finish() { leaving = true; Close(); }

    // ---- the window comes back where it was

    void Remember() {
        Rectangle r = mini ? full : WindowState == FormWindowState.Normal ? Bounds : RestoreBounds;
        bool most = (mini ? was : WindowState) == FormWindowState.Maximized;
        try {
            Directory.CreateDirectory(data);
            File.WriteAllText(Path.Combine(data, "place.txt"), string.Join(" ", new object[] { r.X, r.Y, r.Width, r.Height, most ? 1 : 0 }));
        } catch (IOException) { } catch (UnauthorizedAccessException) { }
    }

    void Remembered() {
        try {
            string[] p = File.ReadAllText(Path.Combine(data, "place.txt")).Split(' ');
            Rectangle r = new Rectangle(int.Parse(p[0]), int.Parse(p[1]), int.Parse(p[2]), int.Parse(p[3]));
            Rectangle seen = Rectangle.Intersect(r, Screen.FromRectangle(r).WorkingArea);
            if (seen.Width < 200 || seen.Height < 200) return;  // that screen is gone
            StartPosition = FormStartPosition.Manual;
            Bounds = r;
            if (p[4] == "1") WindowState = FormWindowState.Maximized;
        } catch (Exception) { }
    }
}

// The folder chooser Windows itself uses. .NET only offers a much older one.
static class Folders {
    [ComImport, Guid("DC1C5A9C-E88A-4dde-A5A1-60F82A20AEF7")] class Dialog { }

    [ComImport, Guid("42f85136-db7e-439c-85f1-e4075d135fc8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IFileDialog {
        [PreserveSig] int Show(IntPtr owner);
        void SetFileTypes(uint n, IntPtr types);
        void SetFileTypeIndex(uint i);
        void GetFileTypeIndex(out uint i);
        void Advise(IntPtr events, out uint cookie);
        void Unadvise(uint cookie);
        void SetOptions(uint o);
        void GetOptions(out uint o);
        void SetDefaultFolder(IShellItem i);
        void SetFolder(IShellItem i);
        void GetFolder(out IShellItem i);
        void GetCurrentSelection(out IShellItem i);
        void SetFileName([MarshalAs(UnmanagedType.LPWStr)] string s);
        void GetFileName([MarshalAs(UnmanagedType.LPWStr)] out string s);
        void SetTitle([MarshalAs(UnmanagedType.LPWStr)] string s);
        void SetOkButtonLabel([MarshalAs(UnmanagedType.LPWStr)] string s);
        void SetFileNameLabel([MarshalAs(UnmanagedType.LPWStr)] string s);
        void GetResult(out IShellItem i);
    }

    [ComImport, Guid("43826D1E-E718-42EE-BC55-A1E261C37BFE"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IShellItem {
        void BindToHandler(IntPtr bc, ref Guid h, ref Guid i, out IntPtr v);
        void GetParent(out IShellItem i);
        void GetDisplayName(uint kind, [MarshalAs(UnmanagedType.LPWStr)] out string s);
    }

    public static string Pick(IntPtr owner) {
        IFileDialog d = (IFileDialog)new Dialog();
        try {
            uint o;
            d.GetOptions(out o);
            d.SetOptions(o | 0x20 | 0x40);  // folders, and only real ones on disk
            d.SetTitle("Choose the folder that holds your music");
            if (d.Show(owner) != 0) return null;
            IShellItem i;
            string path;
            d.GetResult(out i);
            i.GetDisplayName(0x80058000, out path);
            return path;
        } finally { Marshal.ReleaseComObject(d); }
    }
}
