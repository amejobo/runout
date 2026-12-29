#import "Runout.h"
#import <AVFoundation/AVFoundation.h>
#import <ImageIO/ImageIO.h>

// One song: {id, size, mod, added, row: [title, artist, album, albumArtist, disc*1000+track, ms, year, kbps, 1 explicit or 2 clean, genre]}, by its path inside the music folder.
static NSMutableDictionary<NSString *, Dict *> *songs;
static NSMutableDictionary<NSNumber *, NSString *> *byId;
static NSString *indexed; // the music folder that "songs" describes
static long long nextId = 1;
static dispatch_queue_t line;
static const int SIZE = 800;
static const int FORMAT = 2; // raise when tags are read differently, so that files are read again

@implementation Library

+ (void)initialize {
    if (self != [Library class]) return;
    line = dispatch_queue_create("runout.library", DISPATCH_QUEUE_SERIAL);
    songs = [NSMutableDictionary dictionary];
    byId = [NSMutableDictionary dictionary];
}

+ (NSString *)indexFile { return [[Store priv] stringByAppendingPathComponent:@"songs.json"]; }

/** Loads what was known last time, so the library shows at once. */
+ (void)load:(NSString *)root {
    if ([indexed isEqualToString:root]) return;
    [songs removeAllObjects]; [byId removeAllObjects];
    Dict *o = [Store parse:[NSData dataWithContentsOfFile:[self indexFile]]];
    if ([o isKindOfClass:[NSDictionary class]]) {
        nextId = MAX(nextId, [o[@"next"] longLongValue]); // a number is never used for a second song
        // The app's folder moves when it's updated, so only the end of the path is compared.
        if ([o[@"v"] intValue] == FORMAT && [o[@"root"] isEqual:root.lastPathComponent] && [o[@"songs"] isKindOfClass:[NSDictionary class]]) {
            [songs addEntriesFromDictionary:o[@"songs"]];
            for (NSString *k in songs) byId[songs[k][@"id"]] = k;
        }
    }
    indexed = root;
}

+ (void)keep {
    NSData *d = [NSJSONSerialization dataWithJSONObject:@{ @"v": @(FORMAT), @"root": indexed.lastPathComponent, @"next": @(nextId), @"songs": songs } options:0 error:nil];
    [d writeToFile:[self indexFile] options:NSDataWritingAtomic error:nil];
}

+ (NSString *)query {
    NSString *root = [Store root];
    @synchronized (self) {
        [self load:root];
        NSMutableArray *out = [NSMutableArray array];
        for (NSString *k in songs) {
            Dict *s = songs[k]; NSArray *r = s[@"row"];
            if ([r[5] longLongValue] <= 0) continue; // not something this phone can play
            [out addObject:@[s[@"id"], k, r[0], r[1], r[2], r[3], r[4], r[5], r[6], s[@"added"], s[@"mod"], r[7], r.count > 8 ? r[8] : @0, r.count > 9 ? r[9] : @""]];
        }
        return [Store json:@{ @"only": @YES, @"songs": out }];
    }
}

+ (NSString *)path:(long long)song {
    @synchronized (self) {
        [self load:[Store root]];
        NSString *k = byId[@(song)];
        return k ? [[Store root] stringByAppendingPathComponent:k] : nil;
    }
}

+ (BOOL)audio:(NSString *)name {
    return [@[@"mp3", @"m4a", @"m4b", @"aac", @"flac", @"wav", @"aif", @"aiff", @"caf"] containsObject:name.pathExtension.lowercaseString];
}

/** Looks for new, changed and deleted files. "done" can be called more than once, so songs show up as they're read. */
+ (void)scan:(void (^)(BOOL))done {
    dispatch_async(line, ^{
        NSString *root = [Store root];
        @synchronized (self) { [self load:root]; }
        NSMutableSet *gone; @synchronized (self) { gone = [NSMutableSet setWithArray:songs.allKeys]; }
        NSArray *want = @[NSURLIsRegularFileKey, NSURLFileSizeKey, NSURLContentModificationDateKey, NSURLCreationDateKey];
        NSURL *base = [[NSURL fileURLWithPath:root isDirectory:YES] URLByResolvingSymlinksInPath];
        NSDirectoryEnumerator *e = [[NSFileManager defaultManager] enumeratorAtURL:base includingPropertiesForKeys:want
            options:NSDirectoryEnumerationSkipsHiddenFiles | NSDirectoryEnumerationSkipsPackageDescendants errorHandler:^BOOL(NSURL *u, NSError *err) { return YES; }];
        BOOL changed = NO; int fresh = 0;
        if (![[NSFileManager defaultManager] fileExistsAtPath:root]) [gone removeAllObjects]; // a folder that can't be reached right now isn't an empty one
        for (NSURL *u in e) {
            if (![self audio:u.lastPathComponent]) continue;
            NSDictionary *v = [u resourceValuesForKeys:want error:nil];
            if (![v[NSURLIsRegularFileKey] boolValue]) continue;
            NSString *full = u.URLByResolvingSymlinksInPath.path, *top = [base.path stringByAppendingString:@"/"];
            if (![full hasPrefix:top]) continue;
            NSString *k = [[full substringFromIndex:top.length] precomposedStringWithCanonicalMapping]; // the same key as on other devices
            [gone removeObject:k];
            NSNumber *size = v[NSURLFileSizeKey] ?: @0, *mod = @((long long)[v[NSURLContentModificationDateKey] timeIntervalSince1970]);
            Dict *old; @synchronized (self) { old = songs[k]; }
            if (old && [old[@"size"] isEqual:size] && [old[@"mod"] isEqual:mod] && [old[@"row"] count] > 9) continue;
            NSArray *row;
            @autoreleasepool { row = [self read:u size:size.longLongValue]; }
            NSDate *born = v[NSURLCreationDateKey];
            @synchronized (self) {
                if (![indexed isEqualToString:root]) return; // the folder was switched meanwhile
                NSNumber *n = old[@"id"] ?: @(nextId++);
                songs[k] = @{ @"id": n, @"size": size, @"mod": mod, @"added": old[@"added"] ?: @((long long)(born ?: [NSDate date]).timeIntervalSince1970), @"row": row };
                byId[n] = k;
            }
            changed = YES;
            if (++fresh % 40 == 0) dispatch_async(dispatch_get_main_queue(), ^{ done(YES); });
        }
        @synchronized (self) {
            if (![indexed isEqualToString:root]) return;
            for (NSString *k in gone) { [byId removeObjectForKey:songs[k][@"id"]]; [songs removeObjectForKey:k]; changed = YES; }
            if (changed) [self keep];
        }
        BOOL c = changed;
        dispatch_async(dispatch_get_main_queue(), ^{ done(c); });
    });
}

// ---- tags

static NSString *text(id v) { return [v isKindOfClass:[NSString class]] ? [v stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceAndNewlineCharacterSet] : @""; }

/** The number in front of "3/12", or in the four bytes MP4 files use. */
static int numberIn(AVMetadataItem *m) {
    NSData *d = m.dataValue;
    if (![m.value isKindOfClass:[NSString class]] && d.length >= 4) { const unsigned char *b = d.bytes; return b[2] << 8 | b[3]; }
    return m.stringValue ? m.stringValue.intValue : m.numberValue.intValue;
}

/** iTunes keeps its rating in a single byte, which arrives as data or as a number. */
static int ratingIn(AVMetadataItem *m) {
    if ([m.value isKindOfClass:[NSNumber class]]) return m.numberValue.intValue;
    NSData *d = m.dataValue;
    return d.length ? ((const unsigned char *)d.bytes)[d.length - 1] : 0;
}

/** Older MP4 files give the genre as a number, one more than ID3's. */
static int numberIn2(AVMetadataItem *m) {
    if ([m.value isKindOfClass:[NSNumber class]]) return m.numberValue.intValue;
    NSData *d = m.dataValue; const unsigned char *b = d.bytes;
    return d.length >= 2 ? b[d.length - 2] << 8 | b[d.length - 1] : 0;
}

/** Several genres in one tag come with empty characters between them. */
static NSString *genreIn(AVMetadataItem *m) { return text([text(m.stringValue) stringByReplacingOccurrencesOfString:@"\0" withString:@";"]); }

+ (NSArray *)read:(NSURL *)u size:(long long)size {
    NSMutableDictionary *t = [NSMutableDictionary dictionary];
    long long ms = 0;
    if ([u.pathExtension.lowercaseString isEqualToString:@"flac"]) ms = [self flac:u into:t art:NULL];
    else {
        AVURLAsset *a = [AVURLAsset URLAssetWithURL:u options:@{ AVURLAssetPreferPreciseDurationAndTimingKey: @YES }];
        CMTime d = a.duration;
        if (CMTIME_IS_NUMERIC(d)) ms = (long long)(CMTimeGetSeconds(d) * 1000);
        for (AVMetadataItem *m in a.commonMetadata) {
            NSString *v = text(m.stringValue);
            if (!v.length) continue;
            if ([m.commonKey isEqualToString:AVMetadataCommonKeyTitle]) t[@"title"] = t[@"title"] ?: v;
            else if ([m.commonKey isEqualToString:AVMetadataCommonKeyArtist]) t[@"artist"] = t[@"artist"] ?: v;
            else if ([m.commonKey isEqualToString:AVMetadataCommonKeyAlbumName]) t[@"album"] = t[@"album"] ?: v;
        }
        for (AVMetadataItem *m in a.metadata) {
            NSString *k = m.identifier ?: @"";
            if ([k isEqualToString:@"id3/TPE2"] || [k isEqualToString:@"itsk/aART"]) t[@"albumartist"] = text(m.stringValue);
            else if ([k isEqualToString:@"id3/TRCK"] || [k isEqualToString:@"itsk/trkn"]) t[@"track"] = @(numberIn(m));
            else if ([k isEqualToString:@"id3/TPOS"] || [k isEqualToString:@"itsk/disk"]) t[@"disc"] = @(numberIn(m));
            else if ([k isEqualToString:@"id3/TDRC"] || [k isEqualToString:@"id3/TYER"] || [k isEqualToString:@"itsk/%A9day"]) t[@"date"] = text(m.stringValue);
            else if ([k isEqualToString:@"id3/TCON"] || [k isEqualToString:@"itsk/%A9gen"]) t[@"genre"] = genreIn(m);
            else if ([k isEqualToString:@"itsk/gnre"] && ![t[@"genre"] length]) t[@"genre"] = numberIn2(m) > 0 ? [NSString stringWithFormat:@"(%d)", numberIn2(m) - 1] : @"";
            else if ([k isEqualToString:@"itsk/rtng"]) t[@"itunesadvisory"] = [NSString stringWithFormat:@"%d", ratingIn(m)];
            else if ([k isEqualToString:@"id3/TXXX"] && [[m.extraAttributes[AVMetadataExtraAttributeInfoKey] description].uppercaseString isEqualToString:@"ITUNESADVISORY"]) t[@"itunesadvisory"] = text(m.stringValue);
        }
    }
    if (ms <= 0) { // no length in the file's header, or a kind AVAsset won't open: see whether the player can
        AVAudioPlayer *p = [[AVAudioPlayer alloc] initWithContentsOfURL:u error:nil];
        ms = (long long)(p.duration * 1000);
    }
    NSString *name = u.lastPathComponent.stringByDeletingPathExtension;
    int track = [t[@"track"] intValue], disc = [t[@"disc"] intValue], rated = [t[@"itunesadvisory"] intValue];
    return @[[t[@"title"] length] ? t[@"title"] : name, t[@"artist"] ?: @"", t[@"album"] ?: @"", t[@"albumartist"] ?: @"", @(disc * 1000 + track % 1000), @(ms),
        @([t[@"date"] intValue]), @(ms > 0 ? (long long)llround(size * 8.0 / ms) : 0), @(rated == 1 || rated == 4 ? 1 : rated == 2 ? 2 : 0), t[@"genre"] ?: @""];
}

static uint32_t big(const unsigned char *b, int n) { uint32_t v = 0; while (n--) v = v << 8 | *b++; return v; }
static uint32_t little(const unsigned char *b) { return b[0] | b[1] << 8 | b[2] << 16 | (uint32_t)b[3] << 24; }

/** iOS plays FLAC but doesn't read its tags, so this does. Returns the length in ms. */
+ (long long)flac:(NSURL *)u into:(NSMutableDictionary *)t art:(NSData **)art {
    NSFileHandle *f = [NSFileHandle fileHandleForReadingFromURL:u error:nil];
    NSData *head = [f readDataUpToLength:4 error:nil];
    if (head.length == 4 && !memcmp(head.bytes, "ID3", 3)) { // some files have an ID3 block in front
        NSData *r = [f readDataUpToLength:6 error:nil]; const unsigned char *b = r.bytes;
        if (r.length < 6) return 0;
        [f seekToOffset:10 + ((unsigned long long)(b[2] & 127) << 21 | (b[3] & 127) << 14 | (b[4] & 127) << 7 | (b[5] & 127)) error:nil];
        head = [f readDataUpToLength:4 error:nil];
    }
    if (head.length < 4 || memcmp(head.bytes, "fLaC", 4)) return 0;
    long long ms = 0;
    for (BOOL last = NO; !last;) {
        NSData *h = [f readDataUpToLength:4 error:nil];
        if (h.length < 4) break;
        const unsigned char *b = h.bytes; int kind = b[0] & 127; uint32_t n = big(b + 1, 3); last = b[0] >> 7;
        if (kind != 0 && !(kind == 4 && t) && !(kind == 6 && art)) { unsigned long long at = 0; [f getOffset:&at error:nil]; if (![f seekToOffset:at + n error:nil]) break; continue; }
        NSData *d = [f readDataUpToLength:n error:nil];
        if (d.length < n) break;
        b = d.bytes;
        if (kind == 0 && n >= 18) {
            uint32_t rate = b[10] << 12 | b[11] << 4 | b[12] >> 4;
            unsigned long long total = (unsigned long long)(b[13] & 15) << 32 | big(b + 14, 4);
            if (rate) ms = (long long)(total * 1000 / rate);
        } else if (kind == 4 && n >= 8) {
            uint32_t p = little(b); if (p > n - 8) continue; p += 4;
            uint32_t count = little(b + p); p += 4;
            for (uint32_t i = 0; i < count && p + 4 <= n; i++) {
                uint32_t len = little(b + p); p += 4;
                if (len > n - p) break;
                NSString *s = [[NSString alloc] initWithBytes:b + p length:len encoding:NSUTF8StringEncoding]; p += len;
                NSUInteger eq = [s rangeOfString:@"="].location;
                if (!s || eq == NSNotFound) continue;
                NSString *k = [s substringToIndex:eq].lowercaseString, *v = text([s substringFromIndex:eq + 1]);
                if ([k isEqualToString:@"tracknumber"]) k = @"track"; else if ([k isEqualToString:@"discnumber"]) k = @"disc"; else if ([k isEqualToString:@"album artist"]) k = @"albumartist";
                if (v.length && !t[k]) t[k] = v; else if (v.length && [k isEqualToString:@"genre"]) t[k] = [NSString stringWithFormat:@"%@;%@", t[k], v];
            }
        } else if (kind == 6 && n >= 32 && !*art) {
            uint32_t p = 4, len = big(b + p, 4); if (len > n - 12) continue; p += 4 + len;       // type of picture
            len = big(b + p, 4); if (len > n - p - 4) continue; p += 4 + len;                    // description
            if (p + 20 > n) continue; p += 16;                                                    // size and colors
            len = big(b + p, 4); p += 4; if (len > n - p) continue;
            *art = [d subdataWithRange:NSMakeRange(p, len)];
        }
    }
    return ms;
}

// ---- cover art

static NSData *shrink(CGImageSourceRef src) {
    if (!src) return nil;
    NSDictionary *o = @{ (__bridge id)kCGImageSourceCreateThumbnailFromImageAlways: @YES, (__bridge id)kCGImageSourceCreateThumbnailWithTransform: @YES, (__bridge id)kCGImageSourceThumbnailMaxPixelSize: @(SIZE) };
    CGImageRef im = CGImageSourceCreateThumbnailAtIndex(src, 0, (__bridge CFDictionaryRef)o);
    CFRelease(src);
    if (!im) return nil;
    NSData *d = UIImageJPEGRepresentation([UIImage imageWithCGImage:im], .88);
    CGImageRelease(im);
    return d;
}

/** "id-modified" for a song's own art, or "c" and a hash for a picture that was chosen. */
+ (NSData *)art:(NSString *)name {
    NSFileManager *fm = [NSFileManager defaultManager];
    if ([name rangeOfString:@"^c[0-9a-f]{16}$" options:NSRegularExpressionSearch].location != NSNotFound) {
        NSString *f = [NSString stringWithFormat:@"covers/%@.jpg", name];
        return [NSData dataWithContentsOfFile:[[Store shared] stringByAppendingPathComponent:f]] ?: [NSData dataWithContentsOfFile:[[Store priv] stringByAppendingPathComponent:f]]
            ?: [NSData dataWithContentsOfFile:[[Store waiting] stringByAppendingPathComponent:f.lastPathComponent]];
    }
    if ([name rangeOfString:@"^\\d+-\\d+$" options:NSRegularExpressionSearch].location == NSNotFound) return nil;
    NSString *dir = [NSSearchPathForDirectoriesInDomains(NSCachesDirectory, NSUserDomainMask, YES).firstObject stringByAppendingPathComponent:@"art"];
    NSString *f = [dir stringByAppendingPathComponent:[name stringByAppendingString:@".jpg"]];
    NSData *d = [NSData dataWithContentsOfFile:f];
    if (d) return d.length ? d : nil; // an empty file remembers "no art"
    NSString *song = [self path:name.longLongValue];
    if (!song) return nil;
    NSURL *u = [NSURL fileURLWithPath:song]; NSData *raw = nil;
    if ([song.pathExtension.lowercaseString isEqualToString:@"flac"]) [self flac:u into:nil art:&raw];
    else for (AVMetadataItem *m in [AVURLAsset URLAssetWithURL:u options:nil].commonMetadata)
        if ([m.commonKey isEqualToString:AVMetadataCommonKeyArtwork] && m.dataValue.length) { raw = m.dataValue; break; }
    if (raw) d = shrink(CGImageSourceCreateWithData((__bridge CFDataRef)raw, NULL));
    if (!d) { // a picture beside the song
        NSString *folder = song.stringByDeletingLastPathComponent, *best = nil; NSUInteger rank = NSNotFound;
        NSArray *order = @[@"cover", @"folder", @"front", @"album"];
        for (NSString *n in [fm contentsOfDirectoryAtPath:folder error:nil]) {
            NSString *l = n.lowercaseString;
            if (![@[@"jpg", @"jpeg", @"png", @"webp"] containsObject:l.pathExtension]) continue;
            NSUInteger r = [l hasPrefix:@"albumart"] ? 3 : [order indexOfObject:l.stringByDeletingPathExtension];
            if (r < rank) { rank = r; best = n; }
        }
        if (best) d = shrink(CGImageSourceCreateWithURL((__bridge CFURLRef)[NSURL fileURLWithPath:[folder stringByAppendingPathComponent:best]], NULL));
    }
    [fm createDirectoryAtPath:dir withIntermediateDirectories:YES attributes:nil error:nil];
    [d ?: [NSData data] writeToFile:f atomically:YES];
    return d;
}

@end
