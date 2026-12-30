#import "Runout.h"
#import <WebKit/WebKit.h>
#import <UniformTypeIdentifiers/UniformTypeIdentifiers.h>

static NSString *const HOME = @"runout://localhost/";
static __weak WKWebView *page;

void js(NSString *code) {
    dispatch_block_t go = ^{ [page evaluateJavaScript:[NSString stringWithFormat:@"window.app&&(%@);0", code] completionHandler:nil]; };
    if ([NSThread isMainThread]) go(); else dispatch_async(dispatch_get_main_queue(), go);
}

// ---- files for the page, from a private in-app address

@interface Files : NSObject <WKURLSchemeHandler>
@end

@implementation Files { NSHashTable *open; dispatch_queue_t work; }

- (instancetype)init {
    if ((self = [super init])) { open = [NSHashTable hashTableWithOptions:NSPointerFunctionsObjectPointerPersonality]; work = dispatch_queue_create("runout.files", DISPATCH_QUEUE_CONCURRENT); }
    return self;
}

- (void)webView:(WKWebView *)w startURLSchemeTask:(id<WKURLSchemeTask>)task {
    [open addObject:task];
    NSURL *u = task.request.URL;
    if ([u.path isEqualToString:@"/api/player"]) { [self send:[[Player one].snapshot dataUsingEncoding:NSUTF8StringEncoding] type:@"application/json" cache:@"no-store" to:task url:u]; return; }
    if ([u.path isEqualToString:@"/net"] || [u.path isEqualToString:@"/pic"] || [u.path isEqualToString:@"/big"]) { [self ask:u for:task]; return; }
    dispatch_async(work, ^{
        NSString *type = @"application/json", *cache = @"no-store";
        NSData *d = [self get:u type:&type cache:&cache];
        dispatch_async(dispatch_get_main_queue(), ^{ [self send:d type:type cache:cache to:task url:u]; });
    });
}

/** The only way out to the internet, and only to these: Deezer or LRCLIB when the page looks something up, and when a language
    is picked, this project's own page on GitHub and the files Mozilla keeps for translating.
    Answers with one line, the status or 0 for no answer, then the text; for a picture, the name it was put away under. */
- (void)ask:(NSURL *)u for:(id<WKURLSchemeTask>)task {
    static NSURLSession *net; static dispatch_once_t once;
    dispatch_once(&once, ^{
        NSURLSessionConfiguration *c = [NSURLSessionConfiguration ephemeralSessionConfiguration];
        c.timeoutIntervalForRequest = 20; c.HTTPAdditionalHeaders = @{ @"User-Agent": @"Runout (music player for local files)" };
        net = [NSURLSession sessionWithConfiguration:c];
    });
    BOOL large = [u.path isEqualToString:@"/big"], picture = [u.path isEqualToString:@"/pic"]; NSString *to = @"";
    for (NSURLQueryItem *q in [NSURLComponents componentsWithURL:u resolvingAgainstBaseURL:NO].queryItems) if ([q.name isEqualToString:@"u"]) to = q.value ?: @"";
    NSURL *t = [NSURL URLWithString:to];
    void (^say)(NSString *, NSData *) = ^(NSString *line, NSData *rest) {
        NSMutableData *d = [[line stringByAppendingString:@"\n"] dataUsingEncoding:NSUTF8StringEncoding].mutableCopy;
        if (rest) [d appendData:rest];
        dispatch_async(dispatch_get_main_queue(), ^{ [self send:d type:@"text/plain; charset=utf-8" cache:@"no-store" to:task url:u]; });
    };
    if (large) { // a model for translating lyrics
        BOOL ok = [t.scheme isEqualToString:@"https"] && !t.port && !t.user && [t.host isEqualToString:@"firefox-settings-attachments.cdn.mozilla.net"];
        void (^give)(NSData *) = ^(NSData *d) { dispatch_async(dispatch_get_main_queue(), ^{ [self send:d type:@"application/octet-stream" cache:@"no-store" to:task url:u]; }); };
        if (!ok) { give(nil); return; }
        [[net dataTaskWithURL:t completionHandler:^(NSData *d, NSURLResponse *r, NSError *e) {
            give(!e && [r isKindOfClass:[NSHTTPURLResponse class]] && ((NSHTTPURLResponse *)r).statusCode == 200 && d.length < 80 << 20 ? d : nil);
        }] resume];
        return;
    }
    if (![Files allowed:t picture:picture]) { say(@"404", nil); return; }
    [[net dataTaskWithURL:t completionHandler:^(NSData *d, NSURLResponse *r, NSError *e) {
        NSInteger code = [r isKindOfClass:[NSHTTPURLResponse class]] ? ((NSHTTPURLResponse *)r).statusCode : 0;
        if (e || !d || ![Files allowed:r.URL picture:picture] || d.length > 12 << 20) { if (e) NSLog(@"Runout: look up: %@", e); say(@"0", nil); return; }
        if (code != 200 || !picture) { say([NSString stringWithFormat:@"%ld", (long)code], code == 200 ? d : nil); return; }
        const unsigned char *b = d.bytes; NSString *n = @"";
        if (d.length > 4 && b[0] == 0xff && b[1] == 0xd8) {
            n = [@"c" stringByAppendingString:[Store hash:d]];
            NSString *dir = [Store waiting];
            [[NSFileManager defaultManager] createDirectoryAtPath:dir withIntermediateDirectories:YES attributes:nil error:nil];
            if (![d writeToFile:[[dir stringByAppendingPathComponent:n] stringByAppendingString:@".jpg"] atomically:YES]) n = @"";
        }
        say(@"200", [n dataUsingEncoding:NSUTF8StringEncoding]);
    }] resume];
}

+ (BOOL)allowed:(NSURL *)u picture:(BOOL)picture {
    NSString *h = u.host.lowercaseString;
    if (!h || ![u.scheme isEqualToString:@"https"] || u.port || u.user) return NO;
    return picture ? [h hasSuffix:@".dzcdn.net"] || [h hasSuffix:@".deezer.com"] : [h isEqualToString:@"api.deezer.com"] || [h isEqualToString:@"lrclib.net"] || ([h isEqualToString:@"raw.githubusercontent.com"] && [u.path hasPrefix:@"/amejobo/runout/main/languages/"]) || [u.absoluteString isEqualToString:@"https://api.github.com/repos/amejobo/runout/releases/latest"];
}

- (void)webView:(WKWebView *)w stopURLSchemeTask:(id<WKURLSchemeTask>)task { [open removeObject:task]; }

- (void)send:(NSData *)d type:(NSString *)type cache:(NSString *)cache to:(id<WKURLSchemeTask>)task url:(NSURL *)u {
    if (![open containsObject:task]) return; // the page stopped waiting, and answering now would crash
    [open removeObject:task];
    NSDictionary *h = @{ @"Content-Type": type, @"Content-Length": [NSString stringWithFormat:@"%lu", (unsigned long)d.length], @"Cache-Control": cache };
    [task didReceiveResponse:[[NSHTTPURLResponse alloc] initWithURL:u statusCode:d ? 200 : 404 HTTPVersion:@"HTTP/1.1" headerFields:h]];
    [task didReceiveData:d ?: [NSData data]];
    [task didFinish];
}

- (NSData *)get:(NSURL *)u type:(NSString **)type cache:(NSString **)cache {
    NSString *p = u.path, *text = nil;
    if ([p isEqualToString:@"/api/library"]) text = [Library query];
    else if ([p isEqualToString:@"/api/data"]) text = [Store readAll];
    else if ([p hasPrefix:@"/api/shared/"]) text = [Store readDir:[p substringFromIndex:12]];
    else if ([p isEqualToString:@"/api/lyrics"]) {
        NSString *k = @"";
        for (NSURLQueryItem *q in [NSURLComponents componentsWithURL:u resolvingAgainstBaseURL:NO].queryItems) if ([q.name isEqualToString:@"k"]) k = q.value ?: @"";
        text = [Store lyrics:k];
    }
#ifdef TESTING
    else if ([p hasPrefix:@"/shot/"]) text = [[NSFileManager defaultManager] fileExistsAtPath:[NSTemporaryDirectory() stringByAppendingPathComponent:p.lastPathComponent]] ? @"true" : @"false";
#endif
    if (text) return [text dataUsingEncoding:NSUTF8StringEncoding];
    if ([p hasPrefix:@"/art/"]) { *type = @"image/jpeg"; *cache = @"max-age=31536000"; return [Library art:[p substringFromIndex:5]]; }
    if ([p hasPrefix:@"/audio/"]) { // only for measuring loudness and tempo; playing is Player's job
        *type = @"application/octet-stream";
        NSString *f = [Library path:[p substringFromIndex:7].longLongValue];
        return f ? [NSData dataWithContentsOfFile:f options:NSDataReadingMappedIfSafe error:nil] : nil;
    }
    NSString *web = [[NSBundle mainBundle].resourcePath stringByAppendingPathComponent:@"web"], *f = [[web stringByAppendingPathComponent:p] stringByStandardizingPath];
    if (![f hasPrefix:[web stringByAppendingString:@"/"]]) return nil;
    *type = @{ @"html": @"text/html; charset=utf-8", @"js": @"text/javascript; charset=utf-8", @"css": @"text/css; charset=utf-8", @"woff2": @"font/woff2" }[f.pathExtension] ?: @"application/octet-stream";
    *cache = @"no-cache";
    return [NSData dataWithContentsOfFile:f];
}

@end

// ---- the one screen

@interface Screen : UIViewController <WKScriptMessageHandlerWithReply, WKNavigationDelegate, UIDocumentPickerDelegate>
@end

@implementation Screen { WKWebView *web; BOOL picksFolder, pale; }

- (UIStatusBarStyle)preferredStatusBarStyle { return pale ? UIStatusBarStyleDarkContent : UIStatusBarStyleLightContent; }

/** The strip behind the clock, and what shows before the page does. Remembered, so the app opens in the theme it was left in. */
- (void)tint:(NSArray *)c {
    if (c.count != 3) return;
    double r = [c[0] doubleValue] / 255, g = [c[1] doubleValue] / 255, b = [c[2] doubleValue] / 255;
    self.view.backgroundColor = [UIColor colorWithRed:r green:g blue:b alpha:1];
    pale = .3 * r + .59 * g + .11 * b > .55;
    [self setNeedsStatusBarAppearanceUpdate];
}

- (void)viewDidLoad {
    [super viewDidLoad];
    UIColor *deep = [UIColor colorWithRed:18/255.0 green:38/255.0 blue:43/255.0 alpha:1];
    self.view.backgroundColor = deep;
    NSArray *left = [NSUserDefaults.standardUserDefaults arrayForKey:@"tint"];
    if (left.count == 3) { [self tint:left]; deep = self.view.backgroundColor; }
    WKWebViewConfiguration *c = [[WKWebViewConfiguration alloc] init];
    [c setURLSchemeHandler:[[Files alloc] init] forURLScheme:@"runout"];
    [c.userContentController addScriptMessageHandlerWithReply:self contentWorld:WKContentWorld.pageWorld name:@"runout"];
    NSString *shim = [NSString stringWithContentsOfURL:[[NSBundle mainBundle] URLForResource:@"ios" withExtension:@"js"] encoding:NSUTF8StringEncoding error:nil];
    NSString *info = [NSString stringWithFormat:@"window.IOS=%@;\n", [Store json:[self info]]];
    [c.userContentController addUserScript:[[WKUserScript alloc] initWithSource:[info stringByAppendingString:shim ?: @""] injectionTime:WKUserScriptInjectionTimeAtDocumentStart forMainFrameOnly:YES]];
    web = [[WKWebView alloc] initWithFrame:self.view.bounds configuration:c];
    web.navigationDelegate = self;
    web.opaque = NO; web.backgroundColor = deep; web.scrollView.backgroundColor = deep;
    web.scrollView.bounces = NO;
    web.scrollView.contentInsetAdjustmentBehavior = UIScrollViewContentInsetAdjustmentNever;
    web.translatesAutoresizingMaskIntoConstraints = NO;
    [self.view addSubview:web];
    UILayoutGuide *safe = self.view.safeAreaLayoutGuide;
    [NSLayoutConstraint activateConstraints:@[[web.topAnchor constraintEqualToAnchor:safe.topAnchor], [web.bottomAnchor constraintEqualToAnchor:self.view.bottomAnchor],
        [web.leadingAnchor constraintEqualToAnchor:safe.leadingAnchor], [web.trailingAnchor constraintEqualToAnchor:safe.trailingAnchor]]];
    UIScreenEdgePanGestureRecognizer *g = [[UIScreenEdgePanGestureRecognizer alloc] initWithTarget:self action:@selector(edge:)];
    g.edges = UIRectEdgeLeft;
    [web addGestureRecognizer:g];
    page = web;
    [Player one];
    [web loadRequest:[NSURLRequest requestWithURL:[NSURL URLWithString:[HOME stringByAppendingString:@"index.html"]]]];
}

/** What the page needs before it can ask. */
- (NSDictionary *)info {
    NSString *f = [Store folderName];
    return @{ @"device": [Store device], @"plays": [Store plays], @"folder": f ?: @"Runout", @"own": @(!f), @"ipad": @(UIDevice.currentDevice.userInterfaceIdiom == UIUserInterfaceIdiomPad) };
}

- (void)edge:(UIGestureRecognizer *)g { if (g.state == UIGestureRecognizerStateEnded) js(@"app.back()"); }

/** The app came to the front: hand over plays, and look for songs that were added meanwhile. */
- (void)front {
    js([NSString stringWithFormat:@"(IOS.add(%@),app.resumed())", [Store json:[Store plays]]]);
    [self look:NO];
}

- (void)look:(BOOL)asked {
    [Library scan:^(BOOL changed) { if (asked) js(@"app.rescanned()"); else if (changed) js(@"app.resumed()"); }];
}

- (void)webView:(WKWebView *)w didFinishNavigation:(WKNavigation *)n { [self look:NO]; }
- (void)webViewWebContentProcessDidTerminate:(WKWebView *)w { [w reload]; } // iOS took its memory while the app was in the background

- (void)webView:(WKWebView *)w decidePolicyForNavigationAction:(WKNavigationAction *)a decisionHandler:(void (^)(WKNavigationActionPolicy))decide {
    decide([a.request.URL.scheme isEqualToString:@"runout"] || [a.request.URL.scheme isEqualToString:@"about"] ? WKNavigationActionPolicyAllow : WKNavigationActionPolicyCancel);
}

- (void)userContentController:(WKUserContentController *)u didReceiveScriptMessage:(WKScriptMessage *)m replyHandler:(void (^)(id, NSString *))reply {
    if (!m.frameInfo.isMainFrame || ![m.body isKindOfClass:[NSArray class]]) { reply(nil, @"no"); return; }
    NSArray *a = m.body; NSString *cmd = a.firstObject;
    NSString *(^arg)(NSUInteger) = ^NSString *(NSUInteger i) { id v = i < a.count ? a[i] : nil; return [v isKindOfClass:[NSString class]] ? v : [v isKindOfClass:[NSNumber class]] ? [v stringValue] : @""; };
    dispatch_queue_t back = dispatch_get_global_queue(QOS_CLASS_UTILITY, 0);
    if ([cmd isEqualToString:@"player"]) [[Player one] command:arg(1) arg:arg(2)];
    else if ([cmd isEqualToString:@"save"]) dispatch_async([Screen saving], ^{ BOOL ok = [Store write:arg(1)]; js(ok ? @"app.saved(true)" : @"app.saved(false)"); });
    else if ([cmd isEqualToString:@"own"]) dispatch_async(back, ^{ [Store writeOwn:arg(1) text:arg(2) month:arg(3)]; });
    else if ([cmd isEqualToString:@"rescan"]) [self look:YES];
    else if ([cmd isEqualToString:@"tookPlays"]) [Store tookPlays:arg(1).longLongValue];
    else if ([cmd isEqualToString:@"open"]) { if ([arg(1) hasPrefix:@"https://github.com/amejobo/runout/releases/"]) [UIApplication.sharedApplication openURL:[NSURL URLWithString:arg(1)] options:@{} completionHandler:nil]; }
    else if ([cmd isEqualToString:@"copy"]) UIPasteboard.generalPasteboard.string = arg(1);
    else if ([cmd isEqualToString:@"shareText"]) [self share:arg(1)];
    else if ([cmd isEqualToString:@"add"]) [self pick:NO];
    else if ([cmd isEqualToString:@"folder"]) { if ([arg(1) isEqualToString:@"own"]) [self use:nil]; else [self pick:YES]; }
    else if ([cmd isEqualToString:@"tint"]) { // the strip behind the clock follows the page
        NSArray *c = a.count > 1 && [a[1] isKindOfClass:[NSArray class]] ? a[1] : @[];
        for (id v in c) if (![v isKindOfClass:[NSNumber class]]) c = @[];
        [self tint:c]; if (c.count == 3) [NSUserDefaults.standardUserDefaults setObject:c forKey:@"tint"];
    }
    else if ([cmd isEqualToString:@"log"]) NSLog(@"Runout page: %@", arg(1));
    else if ([cmd isEqualToString:@"keepCovers"] || [cmd isEqualToString:@"saveLyrics"]) {
        dispatch_async(back, ^{
            BOOL ok = [cmd isEqualToString:@"keepCovers"] ? [Store keepCovers:arg(1)] : [Store saveLyrics:arg(2) of:arg(1)];
            dispatch_async(dispatch_get_main_queue(), ^{ reply(@(ok), nil); });
        });
        return;
    }
    else if ([cmd isEqualToString:@"addCover"]) {
        dispatch_async(back, ^{
            NSData *d = [[NSData alloc] initWithBase64EncodedString:arg(1) options:NSDataBase64DecodingIgnoreUnknownCharacters];
            NSString *n = d ? [Store addCover:d] : @"";
            dispatch_async(dispatch_get_main_queue(), ^{ reply(n, nil); });
        });
        return;
    }
    else if ([cmd isEqualToString:@"savePicture"]) {
        NSData *d = [[NSData alloc] initWithBase64EncodedString:arg(1) options:NSDataBase64DecodingIgnoreUnknownCharacters];
        NSURL *f = [[NSURL fileURLWithPath:NSTemporaryDirectory()] URLByAppendingPathComponent:[arg(2) stringByAppendingString:@".png"]];
        if ([d writeToURL:f atomically:YES]) [self share:f]; else js(@"toast('Couldn’t save the picture')");
    }
#ifdef TESTING
    else if ([cmd isEqualToString:@"test"]) {
        NSFileHandle *h; NSString *f = [NSSearchPathForDirectoriesInDomains(NSDocumentDirectory, NSUserDomainMask, YES).firstObject stringByAppendingPathComponent:@"test.log"];
        if (![[NSFileManager defaultManager] fileExistsAtPath:f]) [[NSData data] writeToFile:f atomically:YES];
        h = [NSFileHandle fileHandleForWritingAtPath:f]; [h seekToEndOfFile]; [h writeData:[[arg(1) stringByAppendingString:@"\n"] dataUsingEncoding:NSUTF8StringEncoding]]; [h closeFile];
    }
#endif
    reply(@YES, nil);
}

+ (dispatch_queue_t)saving { static dispatch_queue_t q; static dispatch_once_t o; dispatch_once(&o, ^{ q = dispatch_queue_create("runout.save", DISPATCH_QUEUE_SERIAL); }); return q; }

- (void)share:(id)thing {
    UIActivityViewController *v = [[UIActivityViewController alloc] initWithActivityItems:@[thing] applicationActivities:nil];
    v.popoverPresentationController.sourceView = self.view; // an iPad needs to know where to point
    v.popoverPresentationController.sourceRect = CGRectMake(CGRectGetMidX(self.view.bounds), CGRectGetMaxY(self.view.bounds) - 80, 1, 1);
    [self presentViewController:v animated:YES completion:nil];
}

// ---- adding music, or using another app's folder

- (void)pick:(BOOL)folder {
    picksFolder = folder;
    UIDocumentPickerViewController *v = [[UIDocumentPickerViewController alloc] initForOpeningContentTypes:@[folder ? UTTypeFolder : UTTypeAudio] asCopy:!folder];
    v.allowsMultipleSelection = !folder;
    v.delegate = self;
    [self presentViewController:v animated:YES completion:nil];
}

- (void)documentPicker:(UIDocumentPickerViewController *)v didPickDocumentsAtURLs:(NSArray<NSURL *> *)urls {
    if (picksFolder) { if (urls.count) [self use:urls.firstObject]; return; }
    dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{
        NSFileManager *fm = [NSFileManager defaultManager]; NSInteger n = 0;
        for (NSURL *u in urls) {
            NSString *to = [[Store root] stringByAppendingPathComponent:u.lastPathComponent];
            for (int i = 2; [fm fileExistsAtPath:to]; i++) to = [[Store root] stringByAppendingPathComponent:[NSString stringWithFormat:@"%@ %d.%@", u.lastPathComponent.stringByDeletingPathExtension, i, u.pathExtension]];
            NSError *e = nil;
            if ([fm moveItemAtURL:u toURL:[NSURL fileURLWithPath:to] error:&e]) n++; else NSLog(@"Runout: add: %@", e);
        }
        js([NSString stringWithFormat:@"IOS.added(%ld,%lu)", (long)n, (unsigned long)urls.count]);
        dispatch_async(dispatch_get_main_queue(), ^{ [self look:NO]; });
    });
}

- (void)use:(NSURL *)folder {
    [[Player one] command:@"queue" arg:@"{\"q\":[],\"i\":-1}"]; // its songs may not be in the other folder
    [Store useFolder:folder];
    js([NSString stringWithFormat:@"(Object.assign(IOS,%@),app.switched(true))", [Store json:@{ @"folder": [Store folderName] ?: @"Runout", @"own": @(![Store folderName]) }]]);
    [self look:NO];
}

@end

// ---- starting up

@interface Scene : UIResponder <UIWindowSceneDelegate>
@property (nonatomic, strong) UIWindow *window;
@end

@implementation Scene
- (void)scene:(UIScene *)scene willConnectToSession:(UISceneSession *)s options:(UISceneConnectionOptions *)o {
    if (![scene isKindOfClass:[UIWindowScene class]]) return;
    self.window = [[UIWindow alloc] initWithWindowScene:(UIWindowScene *)scene];
    self.window.overrideUserInterfaceStyle = UIUserInterfaceStyleDark;
    self.window.rootViewController = [[Screen alloc] init];
    [self.window makeKeyAndVisible];
}
- (void)sceneDidBecomeActive:(UIScene *)scene { [(Screen *)self.window.rootViewController front]; }
- (void)sceneDidEnterBackground:(UIScene *)scene { [[Player one] remember]; }
@end

@interface AppDelegate : UIResponder <UIApplicationDelegate>
@end

@implementation AppDelegate
- (BOOL)application:(UIApplication *)a didFinishLaunchingWithOptions:(NSDictionary *)o { [Store openFolder]; return YES; }
- (UISceneConfiguration *)application:(UIApplication *)a configurationForConnectingSceneSession:(UISceneSession *)s options:(UISceneConnectionOptions *)o {
    UISceneConfiguration *c = [[UISceneConfiguration alloc] initWithName:nil sessionRole:s.role];
    c.delegateClass = [Scene class];
    return c;
}
@end

int main(int argc, char *argv[]) { @autoreleasepool { return UIApplicationMain(argc, argv, nil, NSStringFromClass([AppDelegate class])); } }
