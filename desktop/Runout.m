// Runout's own window on the Mac. The installer compiles this on your machine.
// It starts crate.py and shows its page in the web view that comes with macOS.
#import <Cocoa/Cocoa.h>
#import <WebKit/WebKit.h>

@interface Runout : NSObject <NSApplicationDelegate, NSWindowDelegate, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler>
@property (strong) NSWindow *window;
@property (strong) WKWebView *web;
@property (strong) NSURL *home;
@property (assign) int tries;
@property (assign) BOOL mini;
@property (assign) NSRect full;
@end

@implementation Runout

- (id)setting:(NSString *)key { return [[NSBundle mainBundle] objectForInfoDictionaryKey:key]; }

- (void)applicationDidFinishLaunching:(NSNotification *)note {
    self.home = [NSURL URLWithString:[NSString stringWithFormat:@"http://127.0.0.1:%@/", [self setting:@"CratePort"]]];
    [self buildMenus];

    NSColor *deep = [NSColor colorWithSRGBRed:13/255.0 green:29/255.0 blue:33/255.0 alpha:1];
    WKWebViewConfiguration *conf = [[WKWebViewConfiguration alloc] init];
    conf.mediaTypesRequiringUserActionForPlayback = WKAudiovisualMediaTypeNone; // the next song starts by itself
    [conf.userContentController addScriptMessageHandler:self name:@"tint"];
    [conf.userContentController addScriptMessageHandler:self name:@"mini"];
    if (@available(macOS 12.3, *)) conf.preferences.elementFullscreenEnabled = YES; // the visualizer can fill the screen
    self.web = [[WKWebView alloc] initWithFrame:NSMakeRect(0, 0, 1240, 800) configuration:conf];
    self.web.navigationDelegate = self;
    self.web.UIDelegate = self;
    self.web.allowsBackForwardNavigationGestures = NO;
    self.web.underPageBackgroundColor = deep;

    self.window = [[NSWindow alloc] initWithContentRect:NSMakeRect(0, 0, 1240, 800)
        styleMask:NSWindowStyleMaskTitled | NSWindowStyleMaskClosable | NSWindowStyleMaskMiniaturizable | NSWindowStyleMaskResizable
        backing:NSBackingStoreBuffered defer:NO];
    self.window.title = @"Runout";
    self.window.titleVisibility = NSWindowTitleHidden;
    self.window.titlebarAppearsTransparent = YES;
    self.window.backgroundColor = deep;
    self.window.appearance = [NSAppearance appearanceNamed:NSAppearanceNameDarkAqua];
    self.window.contentMinSize = NSMakeSize(620, 460);
    self.window.releasedWhenClosed = NO;
    self.window.delegate = self;
    self.window.contentView = self.web;
    [self tint:[NSUserDefaults.standardUserDefaults stringForKey:@"tint"]]; // the theme it was left in
    [self.window center];
    [self.window setFrameAutosaveName:@"Main"];
    [self.window makeKeyAndOrderFront:nil];
    [NSApp activateIgnoringOtherApps:YES];
    [self start];
}

// ---- the window's edge follows the page's theme: "#edge:#page:1", 1 for a light one

- (void)userContentController:(WKUserContentController *)u didReceiveScriptMessage:(WKScriptMessage *)m {
    if (![m.body isKindOfClass:[NSString class]] || ![m.frameInfo.request.URL.host isEqualToString:self.home.host]) return;
    if ([m.name isEqualToString:@"mini"]) { [self shrink:[m.body isEqualToString:@"1"]]; return; }
    [self tint:m.body];
    [NSUserDefaults.standardUserDefaults setObject:m.body forKey:@"tint"];
}

// The mini player is this same window, made small and kept above the others. It remembers its own place.
- (void)shrink:(BOOL)on {
    if (on == self.mini) return;
    NSWindow *w = self.window;
    if (w.styleMask & NSWindowStyleMaskFullScreen) return;
    self.mini = on;
    if (on) {
        self.full = w.frame;
        [w setFrameAutosaveName:@""];
        w.contentMinSize = NSMakeSize(280, 96);
        NSRect r = NSMakeRect(NSMaxX(w.screen.visibleFrame) - 400, NSMinY(w.screen.visibleFrame) + 20, 380, 150);
        [w setFrame:r display:YES animate:YES];
        [w setFrameAutosaveName:@"Mini"];
        w.level = NSFloatingWindowLevel;
        w.collectionBehavior = NSWindowCollectionBehaviorCanJoinAllSpaces | NSWindowCollectionBehaviorFullScreenAuxiliary;
    } else {
        [w setFrameAutosaveName:@""];
        w.level = NSNormalWindowLevel;
        w.collectionBehavior = NSWindowCollectionBehaviorDefault;
        w.contentMinSize = NSMakeSize(620, 460);
        [w setFrame:self.full display:YES animate:YES];
        [w setFrameAutosaveName:@"Main"];
    }
}

- (void)tint:(NSString *)s {
    NSArray<NSString *> *p = [s componentsSeparatedByString:@":"]; unsigned v = 0;
    if (p.count != 3 || p[0].length != 7 || ![[NSScanner scannerWithString:[p[0] substringFromIndex:1]] scanHexInt:&v]) return;
    NSColor *c = [NSColor colorWithSRGBRed:(v >> 16 & 255) / 255.0 green:(v >> 8 & 255) / 255.0 blue:(v & 255) / 255.0 alpha:1];
    self.window.backgroundColor = c;
    self.web.underPageBackgroundColor = c;
    self.window.appearance = [NSAppearance appearanceNamed:[p[2] isEqualToString:@"1"] ? NSAppearanceNameAqua : NSAppearanceNameDarkAqua];
}

// ---- the server behind the page

- (void)start {
    NSTask *task = [[NSTask alloc] init];
    task.executableURL = [NSURL fileURLWithPath:[self setting:@"CratePython"]];
    task.arguments = @[[self setting:@"CrateScript"], @"start"];
    task.standardOutput = [NSFileHandle fileHandleWithNullDevice];
    task.standardError = [NSFileHandle fileHandleWithNullDevice];
    __weak Runout *me = self;
    task.terminationHandler = ^(NSTask *t) {
        BOOL ok = t.terminationStatus == 0;
        dispatch_async(dispatch_get_main_queue(), ^{ ok ? [me load] : [me failed]; });
    };
    NSError *err = nil;
    if (![task launchAndReturnError:&err]) [self failed];
}

- (void)load { [self.web loadRequest:[NSURLRequest requestWithURL:self.home]]; }

- (void)failed {
    NSAlert *a = [[NSAlert alloc] init];
    a.messageText = @"Runout couldn’t start";
    a.informativeText = @"Run the install command again. If Python was updated or removed since you installed Runout, that fixes it. Details are in log.txt, in Library/Application Support/Crate.";
    [a runModal];
    [NSApp terminate:nil];
}

- (void)webView:(WKWebView *)v didFinishNavigation:(WKNavigation *)n { self.tries = 0; }

- (void)webView:(WKWebView *)v didFailProvisionalNavigation:(WKNavigation *)n withError:(NSError *)e {
    if (++self.tries > 5) { [self failed]; return; }
    __weak Runout *me = self;
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, NSEC_PER_SEC), dispatch_get_main_queue(), ^{ [me start]; });
}

- (void)webViewWebContentProcessDidTerminate:(WKWebView *)v { [self start]; }

// Only Runout's own page opens in this window; anything else goes to your browser.
- (void)webView:(WKWebView *)v decidePolicyForNavigationAction:(WKNavigationAction *)a decisionHandler:(void (^)(WKNavigationActionPolicy))decide {
    NSURL *u = a.request.URL;
    BOOL ours = [u.host isEqualToString:self.home.host] && [u.port isEqual:self.home.port];
    if (!ours && ([u.scheme isEqualToString:@"http"] || [u.scheme isEqualToString:@"https"])) [[NSWorkspace sharedWorkspace] openURL:u];
    decide(ours ? WKNavigationActionPolicyAllow : WKNavigationActionPolicyCancel);
}

// Choosing a picture for a cover.
- (void)webView:(WKWebView *)v runOpenPanelWithParameters:(WKOpenPanelParameters *)p initiatedByFrame:(WKFrameInfo *)f completionHandler:(void (^)(NSArray<NSURL *> *))done {
    NSOpenPanel *panel = [NSOpenPanel openPanel];
    panel.allowsMultipleSelection = p.allowsMultipleSelection;
    panel.message = @"Choose a picture";
    [panel beginSheetModalForWindow:self.window completionHandler:^(NSModalResponse r) { done(r == NSModalResponseOK ? panel.URLs : nil); }];
}

// ---- closing the window keeps the music going; the Dock icon brings it back

- (BOOL)windowShouldClose:(NSWindow *)w {
    if (w.styleMask & NSWindowStyleMaskFullScreen) [w toggleFullScreen:nil]; else [w orderOut:nil];
    return NO;
}

- (BOOL)applicationShouldHandleReopen:(NSApplication *)app hasVisibleWindows:(BOOL)visible {
    [self.window makeKeyAndOrderFront:nil];
    return YES;
}

- (BOOL)applicationShouldTerminateAfterLastWindowClosed:(NSApplication *)app { return NO; }

// ---- menus

- (void)js:(NSString *)code { [self.web evaluateJavaScript:code completionHandler:nil]; }
- (void)playPause:(id)sender { [self js:@"cur() && ACT.toggle(); 0"]; }
- (void)nextSong:(id)sender { [self js:@"ACT.next(); 0"]; }
- (void)previousSong:(id)sender { [self js:@"ACT.prev(); 0"]; }
- (void)find:(id)sender { [self js:@"go('search'); $('#q').focus(); $('#q').select(); 0"]; }
- (void)goBack:(id)sender { [self js:@"back(); 0"]; }
- (void)showWindow:(id)sender { [self.window makeKeyAndOrderFront:nil]; }

- (NSMenu *)menu:(NSString *)title in:(NSMenu *)bar {
    NSMenuItem *top = [[NSMenuItem alloc] initWithTitle:title action:NULL keyEquivalent:@""];
    NSMenu *m = [[NSMenu alloc] initWithTitle:title];
    top.submenu = m;
    [bar addItem:top];
    return m;
}

- (void)buildMenus {
    NSMenu *bar = [[NSMenu alloc] initWithTitle:@""];
    unichar left = NSLeftArrowFunctionKey, right = NSRightArrowFunctionKey;

    NSMenu *m = [self menu:@"Runout" in:bar];
    [m addItemWithTitle:@"About Runout" action:@selector(orderFrontStandardAboutPanel:) keyEquivalent:@""];
    [m addItem:[NSMenuItem separatorItem]];
    [m addItemWithTitle:@"Hide Runout" action:@selector(hide:) keyEquivalent:@"h"];
    [m addItemWithTitle:@"Quit Runout" action:@selector(terminate:) keyEquivalent:@"q"];

    m = [self menu:@"Edit" in:bar];
    [m addItemWithTitle:@"Undo" action:@selector(undo:) keyEquivalent:@"z"];
    [m addItemWithTitle:@"Redo" action:@selector(redo:) keyEquivalent:@"Z"];
    [m addItem:[NSMenuItem separatorItem]];
    [m addItemWithTitle:@"Cut" action:@selector(cut:) keyEquivalent:@"x"];
    [m addItemWithTitle:@"Copy" action:@selector(copy:) keyEquivalent:@"c"];
    [m addItemWithTitle:@"Paste" action:@selector(paste:) keyEquivalent:@"v"];
    [m addItemWithTitle:@"Select All" action:@selector(selectAll:) keyEquivalent:@"a"];
    [m addItem:[NSMenuItem separatorItem]];
    [m addItemWithTitle:@"Search" action:@selector(find:) keyEquivalent:@"f"];

    m = [self menu:@"Playback" in:bar];
    [m addItemWithTitle:@"Play or Pause" action:@selector(playPause:) keyEquivalent:@"p"];
    [m addItemWithTitle:@"Next Song" action:@selector(nextSong:) keyEquivalent:[NSString stringWithCharacters:&right length:1]];
    [m addItemWithTitle:@"Previous Song" action:@selector(previousSong:) keyEquivalent:[NSString stringWithCharacters:&left length:1]];

    m = [self menu:@"Window" in:bar];
    [m addItemWithTitle:@"Back" action:@selector(goBack:) keyEquivalent:@"["];
    [m addItemWithTitle:@"Close Window" action:@selector(performClose:) keyEquivalent:@"w"];
    [m addItemWithTitle:@"Minimize" action:@selector(performMiniaturize:) keyEquivalent:@"m"];
    [m addItemWithTitle:@"Show Runout" action:@selector(showWindow:) keyEquivalent:@"0"];
    [NSApp setMainMenu:bar];
    [NSApp setWindowsMenu:m];
}

@end

int main(int argc, const char *argv[]) {
    @autoreleasepool {
        NSApplication *app = [NSApplication sharedApplication];
        static Runout *crate; // the application doesn't keep its delegate alive
        crate = [[Runout alloc] init];
        app.delegate = crate;
        [app setActivationPolicy:NSApplicationActivationPolicyRegular];
        [app run];
    }
    return 0;
}
