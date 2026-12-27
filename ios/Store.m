#import "Runout.h"
#import <CommonCrypto/CommonDigest.h>

static NSURL *outside; // a folder of another app's that we've been let into
static NSUserDefaults *prefs(void) { return [NSUserDefaults standardUserDefaults]; }

@implementation Store

+ (id)parse:(NSData *)data { return data ? [NSJSONSerialization JSONObjectWithData:data options:NSJSONReadingFragmentsAllowed error:nil] : nil; }

+ (NSString *)json:(id)object {
    NSData *d = object ? [NSJSONSerialization dataWithJSONObject:object options:NSJSONWritingFragmentsAllowed error:nil] : nil;
    return d ? [[NSString alloc] initWithData:d encoding:NSUTF8StringEncoding] : @"null";
}

+ (NSString *)hash:(NSData *)data {
    unsigned char h[CC_SHA1_DIGEST_LENGTH];
    CC_SHA1(data.bytes, (CC_LONG)data.length, h);
    NSMutableString *s = [NSMutableString string];
    for (int i = 0; i < 8; i++) [s appendFormat:@"%02x", h[i]];
    return s;
}

// ---- places

+ (NSString *)documents { return NSSearchPathForDirectoriesInDomains(NSDocumentDirectory, NSUserDomainMask, YES).firstObject; }

+ (NSString *)priv {
    NSString *p = [NSSearchPathForDirectoriesInDomains(NSApplicationSupportDirectory, NSUserDomainMask, YES).firstObject stringByAppendingPathComponent:@"Runout"];
    [[NSFileManager defaultManager] createDirectoryAtPath:p withIntermediateDirectories:YES attributes:nil error:nil];
    return p;
}

+ (NSString *)root { @synchronized (self) { return outside ? outside.path : [self documents]; } }
+ (NSString *)shared { return [[self root] stringByAppendingPathComponent:@"Crate"]; }
+ (NSString *)folderName { @synchronized (self) { return outside.lastPathComponent; } }

+ (void)useFolder:(NSURL *)url {
    NSData *mark = nil;
    if (url) {
        if (![url startAccessingSecurityScopedResource]) return;
        mark = [url bookmarkDataWithOptions:0 includingResourceValuesForKeys:nil relativeToURL:nil error:nil];
    }
    @synchronized (self) { [outside stopAccessingSecurityScopedResource]; outside = url; }
    if (mark) [prefs() setObject:mark forKey:@"folder"]; else [prefs() removeObjectForKey:@"folder"];
}

+ (void)openFolder {
    NSData *mark = [prefs() dataForKey:@"folder"];
    if (!mark) return;
    BOOL stale = NO;
    NSURL *u = [NSURL URLByResolvingBookmarkData:mark options:0 relativeToURL:nil bookmarkDataIsStale:&stale error:nil];
    if (!u || ![u startAccessingSecurityScopedResource]) return; // the other app is gone: back to Runout's own folder
    @synchronized (self) { outside = u; }
    if (stale) {
        NSData *fresh = [u bookmarkDataWithOptions:0 includingResourceValuesForKeys:nil relativeToURL:nil error:nil];
        if (fresh) [prefs() setObject:fresh forKey:@"folder"];
    }
}

+ (NSString *)device {
    @synchronized (self) {
        NSString *d = [prefs() stringForKey:@"device"];
        if (!d) {
            NSString *id4 = [[[NSUUID UUID].UUIDString lowercaseString] substringToIndex:4];
            d = [NSString stringWithFormat:@"%@-%@", UIDevice.currentDevice.userInterfaceIdiom == UIUserInterfaceIdiomPad ? @"ipad" : @"iphone", id4];
            [prefs() setObject:d forKey:@"device"];
        }
        return d;
    }
}

// ---- likes, playlists and the rest

+ (BOOL)put:(NSData *)data at:(NSString *)path {
    [[NSFileManager defaultManager] createDirectoryAtPath:path.stringByDeletingLastPathComponent withIntermediateDirectories:YES attributes:nil error:nil];
    NSError *e = nil;
    if ([data writeToFile:path options:NSDataWritingAtomic error:&e]) return YES;
    NSLog(@"Runout: couldn't write %@: %@", path, e);
    return NO;
}

+ (NSArray<NSString *> *)files:(NSString *)dir {
    NSMutableArray *out = [NSMutableArray array];
    for (NSString *n in [[[NSFileManager defaultManager] contentsOfDirectoryAtPath:dir error:nil] sortedArrayUsingSelector:@selector(compare:)])
        if (![n hasPrefix:@"."]) [out addObject:n];
    return out;
}

+ (NSString *)readAll {
    NSMutableArray *all = [NSMutableArray array];
    @synchronized (self) {
        NSMutableArray *paths = [NSMutableArray arrayWithObject:[[self priv] stringByAppendingPathComponent:@"library.json"]];
        for (NSString *n in [self files:[self shared]]) if ([n hasSuffix:@".json"]) [paths addObject:[[self shared] stringByAppendingPathComponent:n]];
        for (NSString *p in paths) {
            id o = [self parse:[NSData dataWithContentsOfFile:p]]; // a half-synced file is left out until it's whole
            if ([o isKindOfClass:[NSDictionary class]]) [all addObject:o];
        }
    }
    return [self json:all];
}

+ (BOOL)write:(NSString *)json {
    NSData *d = [json dataUsingEncoding:NSUTF8StringEncoding];
    @synchronized (self) {
        [self put:d at:[[self priv] stringByAppendingPathComponent:@"library.json"]];
        return [self put:d at:[[self shared] stringByAppendingPathComponent:[[self device] stringByAppendingString:@".json"]]];
    }
}

+ (BOOL)isShared:(NSString *)name { return [@[@"loudness", @"mix", @"now", @"history", @"lyrics"] containsObject:name]; }

+ (NSString *)readDir:(NSString *)name {
    NSMutableArray *out = [NSMutableArray array];
    if (![self isShared:name]) return @"[]";
    NSString *dir = [[self shared] stringByAppendingPathComponent:name];
    for (NSString *n in [self files:dir]) {
        if (![n hasSuffix:@".json"] && ![n hasSuffix:@".tsv"]) continue;
        NSString *t = [NSString stringWithContentsOfFile:[dir stringByAppendingPathComponent:n] encoding:NSUTF8StringEncoding error:nil];
        if (t) [out addObject:@[n, t]];
    }
    return [self json:out];
}

+ (void)writeOwn:(NSString *)name text:(NSString *)text month:(NSString *)month {
    if (![self isShared:name]) return;
    NSString *dir = [[self shared] stringByAppendingPathComponent:name];
    NSData *d = [text dataUsingEncoding:NSUTF8StringEncoding];
    @synchronized (self) {
        if (!month.length) { [self put:d at:[dir stringByAppendingPathComponent:[[self device] stringByAppendingString:@".json"]]]; return; }
        if ([month rangeOfString:@"^\\d{4}-\\d{2}$" options:NSRegularExpressionSearch].location == NSNotFound) return;
        NSString *p = [dir stringByAppendingPathComponent:[NSString stringWithFormat:@"%@-%@.tsv", [self device], month]];
        NSMutableData *all = [NSMutableData dataWithContentsOfFile:p] ?: [NSMutableData data];
        [all appendData:d];
        [self put:all at:p];
    }
}

/** Lyrics Runout found, here or on another device, or a .lrc file beside the song. */
+ (NSString *)lyrics:(NSString *)key {
    NSString *n = [[self hash:[key dataUsingEncoding:NSUTF8StringEncoding]] stringByAppendingString:@".json"];
    NSData *d = [NSData dataWithContentsOfFile:[[[self shared] stringByAppendingPathComponent:@"lyrics"] stringByAppendingPathComponent:n]];
    id o = [self parse:d];
    if ([o isKindOfClass:[NSDictionary class]]) return [self json:o];
    if ([key rangeOfString:@".."].location != NSNotFound) return @"{}";
    NSString *p = [[[[self root] stringByAppendingPathComponent:key] stringByDeletingPathExtension] stringByAppendingPathExtension:@"lrc"];
    NSString *l = [NSString stringWithContentsOfFile:p encoding:NSUTF8StringEncoding error:nil];
    if (!l) return @"{}";
    NSRegularExpression *tags = [NSRegularExpression regularExpressionWithPattern:@"^\\[[^\\]]*\\]" options:NSRegularExpressionAnchorsMatchLines error:nil];
    return [self json:@{ @"synced": l, @"plain": [tags stringByReplacingMatchesInString:l options:0 range:NSMakeRange(0, l.length) withTemplate:@""] }];
}

/** Keeps a picture chosen as a cover, named by its contents. */
+ (NSString *)addCover:(NSData *)b {
    const unsigned char *c = b.bytes;
    if (b.length < 4 || c[0] != 0xff || c[1] != 0xd8) return @"";
    NSString *n = [@"c" stringByAppendingString:[self hash:b]], *f = [@"covers/" stringByAppendingFormat:@"%@.jpg", n];
    if ([self put:b at:[[self shared] stringByAppendingPathComponent:f]]) return n;
    return [self put:b at:[[self priv] stringByAppendingPathComponent:f]] ? n : @"";
}

+ (NSString *)waiting { return [NSSearchPathForDirectoriesInDomains(NSCachesDirectory, NSUserDomainMask, YES).firstObject stringByAppendingPathComponent:@"found"]; }

+ (BOOL)keepCovers:(NSString *)names {
    NSArray *a = [self parse:[names dataUsingEncoding:NSUTF8StringEncoding]];
    if (![a isKindOfClass:[NSArray class]]) return NO;
    for (NSString *n in a) {
        if (![n isKindOfClass:[NSString class]] || [n rangeOfString:@"^c[0-9a-f]{16}$" options:NSRegularExpressionSearch].location == NSNotFound) return NO;
        NSString *f = [n stringByAppendingString:@".jpg"], *to = [[[self shared] stringByAppendingPathComponent:@"covers"] stringByAppendingPathComponent:f];
        if ([[NSFileManager defaultManager] fileExistsAtPath:to]) continue;
        NSData *d = [NSData dataWithContentsOfFile:[[self waiting] stringByAppendingPathComponent:f]];
        if (!d || ![self put:d at:to]) return NO;
    }
    return YES;
}

+ (BOOL)saveLyrics:(NSString *)json of:(NSString *)key {
    NSData *d = [json dataUsingEncoding:NSUTF8StringEncoding];
    if (![[self parse:d] isKindOfClass:[NSDictionary class]]) return NO;
    NSString *n = [[self hash:[key dataUsingEncoding:NSUTF8StringEncoding]] stringByAppendingString:@".json"];
    return [self put:d at:[[[self shared] stringByAppendingPathComponent:@"lyrics"] stringByAppendingPathComponent:n]];
}

// ---- plays: logged here, because the page may be asleep when a song finishes

+ (void)logPlay:(NSString *)key {
    if (!key.length) return;
    @synchronized (self) {
        long long n = [prefs() integerForKey:@"playNumber"] + 1;
        NSMutableArray *a = [([prefs() arrayForKey:@"plays"] ?: @[]) mutableCopy];
        [a addObject:@[@(n), key, @((long long)([NSDate date].timeIntervalSince1970 * 1000))]];
        [prefs() setInteger:(NSInteger)n forKey:@"playNumber"];
        [prefs() setObject:a forKey:@"plays"];
    }
}

+ (NSArray *)plays { @synchronized (self) { return [prefs() arrayForKey:@"plays"] ?: @[]; } }

+ (void)tookPlays:(long long)last {
    @synchronized (self) {
        NSMutableArray *left = [NSMutableArray array];
        for (NSArray *p in [self plays]) if ([p[0] longLongValue] > last) [left addObject:p];
        [prefs() setObject:left forKey:@"plays"];
    }
}

@end
