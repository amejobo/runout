#import "Runout.h"
#import <AVFoundation/AVFoundation.h>
#import <MediaPlayer/MediaPlayer.h>

enum { NONE, ALL, ONE };

@interface Player () <AVAudioPlayerDelegate>
@end

@implementation Player {
    /** One queue entry, as the page sends it: {i:id, k:key, t:title, a:artist, l:album, c:cover, d:ms, b/o:album and place in it} */
    NSMutableArray<NSMutableDictionary *> *queue;
    NSInteger index, nextIndex; int repeat, failures;
    long long resumeAt;
    AVAudioPlayer *cur, *next, *old;
    BOOL wantPlay, resumeAfter, counted, chained;
    double sleepAt;
    // Crossfade: the song on its way out keeps playing in "old" while "cur" comes in.
    int fade, fadeLen; BOOL seam, even, fading; float oldVol; double fadeAt;
    // Automix: the page works out where and how to mix; "m" on a queue entry is its plan for the entry after it.
    BOOL automix, due, nudged; long long longest; Dict *mix; double ease, synced;
    NSString *artName; MPMediaItemArtwork *art;
    double pace; // the speed someone chose; 1 leaves songs as they are
    long long loopId, loopA, loopB; // one part of a song, over and over
}

+ (Player *)one { static Player *p; static dispatch_once_t o; dispatch_once(&o, ^{ p = [[Player alloc] init]; }); return p; }

#ifdef TESTING
static NSMutableArray *events; // for the self-test: what happened when, whatever the simulator's speed
#define NOTE(what) [(events = events ?: [NSMutableArray array]) addObject:@[what, @(index), @((long long)now()), @([self pos])]]
#else
#define NOTE(what)
#endif

static double now(void) { return CACurrentMediaTime() * 1000; }
static NSUserDefaults *prefs(void) { return [NSUserDefaults standardUserDefaults]; }

- (instancetype)init {
    if (!(self = [super init])) return nil;
    NSUserDefaults *p = prefs();
    [p registerDefaults:@{ @"seam": @YES, @"index": @-1, @"long": @(LLONG_MAX) }];
    fade = (int)[p integerForKey:@"fade"]; seam = [p boolForKey:@"seam"]; even = [p boolForKey:@"even"]; automix = [p boolForKey:@"auto"];
    longest = [[p objectForKey:@"long"] longLongValue];
    pace = [p doubleForKey:@"pace"]; if (pace < .5 || pace > 2) pace = 1;
    queue = [NSMutableArray array]; nextIndex = -1;
    id q = [Store parse:[NSData dataWithContentsOfFile:[self queueFile]]];
    if ([q isKindOfClass:[NSArray class]]) for (Dict *o in q) [queue addObject:[o mutableCopy]];
    index = [p integerForKey:@"index"]; resumeAt = [p integerForKey:@"pos"]; repeat = (int)[p integerForKey:@"repeat"];
    if (index >= (NSInteger)queue.count) { index = (NSInteger)queue.count - 1; resumeAt = 0; }

    AVAudioSession *s = [AVAudioSession sharedInstance];
    [s setCategory:AVAudioSessionCategoryPlayback error:nil];
    NSNotificationCenter *c = [NSNotificationCenter defaultCenter];
    [c addObserver:self selector:@selector(interrupted:) name:AVAudioSessionInterruptionNotification object:s];
    [c addObserver:self selector:@selector(rerouted:) name:AVAudioSessionRouteChangeNotification object:s];
    [c addObserver:self selector:@selector(reset) name:AVAudioSessionMediaServicesWereResetNotification object:s];

    MPRemoteCommandCenter *r = [MPRemoteCommandCenter sharedCommandCenter];
    __weak Player *me = self;
    MPRemoteCommandHandlerStatus (^ok)(void (^)(Player *)) = ^(void (^f)(Player *)) { Player *p = me; if (p) f(p); return MPRemoteCommandHandlerStatusSuccess; };
    [r.playCommand addTargetWithHandler:^(MPRemoteCommandEvent *e) { return ok(^(Player *p) { [p play]; }); }];
    [r.pauseCommand addTargetWithHandler:^(MPRemoteCommandEvent *e) { return ok(^(Player *p) { [p pause]; }); }];
    [r.togglePlayPauseCommand addTargetWithHandler:^(MPRemoteCommandEvent *e) { return ok(^(Player *p) { [p toggle]; }); }];
    [r.nextTrackCommand addTargetWithHandler:^(MPRemoteCommandEvent *e) { return ok(^(Player *p) { [p skip:1]; }); }];
    [r.previousTrackCommand addTargetWithHandler:^(MPRemoteCommandEvent *e) { return ok(^(Player *p) { [p back]; }); }];
    [r.changePlaybackPositionCommand addTargetWithHandler:^(MPRemoteCommandEvent *e) {
        long long at = (long long)(((MPChangePlaybackPositionCommandEvent *)e).positionTime * 1000);
        return ok(^(Player *p) { [p seek:at]; });
    }];
    return self;
}

// ---- timers, by name, so each can be cancelled

- (void)later:(SEL)what ms:(double)ms {
    [NSObject cancelPreviousPerformRequestsWithTarget:self selector:what object:nil];
    [self performSelector:what withObject:nil afterDelay:ms / 1000 inModes:@[NSRunLoopCommonModes]];
}
- (void)never:(SEL)what { [NSObject cancelPreviousPerformRequestsWithTarget:self selector:what object:nil]; }

- (void)tick {
    if (!wantPlay) return;
    if (sleepAt > 0 && [NSDate date].timeIntervalSince1970 * 1000 >= sleepAt) { sleepAt = 0; [self pause]; return; }
    long long p = [self pos], d = [self length:cur];
    if (cur && !counted && (p > 30000 || (d > 0 && p > d / 2))) {
        counted = YES;
        [Store logPlay:[self item:index][@"k"]];
        js([NSString stringWithFormat:@"(IOS.add(%@),app.played())", [Store json:[Store plays]]]);
    }
    if (cur && next && !chained && !fading) {
        Dict *m = [self plan];
        if (m && p < [m[@"at"] longLongValue] + 400) {
            double wait = ([m[@"at"] doubleValue] - p) / pace;
            if (wait <= 320 && !due) { due = YES; [self later:@selector(begin) ms:MAX(0, wait)]; }
        } else if ([self blends:index into:nextIndex]) {
            long long left = (d - p) / pace, f = MIN(automix ? 5000 : fade, MIN(d, [self length:next]) / 3 / pace);
            if (left > 0 && left <= f) [self blend:(int)left plan:nil];
        } else if (d - p < 4000 * pace) [self chain];
    }
    [self later:@selector(tick) ms:fade > 0 || automix ? 200 : 500];
}

/** Books the next song to start on the exact sample this one ends, so albums play without gaps. */
- (void)chain {
    double left = cur.duration - cur.currentTime;
    if (!cur.playing || left < .15) return; // too late to book: ended does it instead
    chained = [next playAtTime:cur.deviceCurrentTime + left / (cur.enableRate ? cur.rate : 1)];
}

- (void)unchain { if (!chained) return; chained = NO; [next stop]; next.currentTime = 0; [next prepareToPlay]; }

- (BOOL)looping { return loopB > 0 && [[self item:index][@"i"] longLongValue] == loopId; }

- (void)around {
    [self never:@selector(around)];
    if (![self looping]) { loopB = 0; return; }
    double left = 250;
    if (wantPlay && cur) {
        long long end = MIN(loopB, [self length:cur] - 150), p = [self pos];
        if (p >= end) { cur.currentTime = loopA / 1000.0; [self show]; } else left = MIN(250, MAX(8, (end - p) / pace));
    }
    [self later:@selector(around) ms:left];
}

- (void)ramp {
    if (!fading) return;
    double el = now() - fadeAt, t = el / fadeLen;
    if (t >= 1) { [self endFade]; return; }
    cur.volume = [self gain:index] * sin(t * M_PI_2);
    old.volume = oldVol * cos(t * M_PI_2);
    if ([mix[@"beat"] intValue] == 1 && old && el > 150 && el - synced > (el < 1700 ? 250 : 2000)) {
        // Starting takes a moment: catch up while it's still quiet, then hold the beat.
        synced = el;
        double r = [self rate], off = [mix[@"from"] doubleValue] + (old.currentTime * 1000 - [mix[@"at"] doubleValue]) * r - cur.currentTime * 1000, lim = el < 1700 ? .1 : .012;
        if (fabs(off) > 6 || nudged) { nudged = fabs(off) > 6; [self speed:r * (1 + MAX(-lim, MIN(lim, off / (el < 1700 ? 500 : 2500))))]; }
    }
    [self later:@selector(ramp) ms:40];
}

- (double)rate { return mix[@"rate"] ? [mix[@"rate"] doubleValue] : 1; }

/** The page's plan for going from this song to the one lined up, if it still applies. */
- (Dict *)plan {
    Dict *m = automix ? [self item:index][@"m"] : nil;
    return m && nextIndex >= 0 && [m[@"n"] longLongValue] == [[self item:nextIndex][@"i"] longLongValue] ? m : nil;
}

- (void)begin {
    due = NO;
    Dict *m = [self plan];
    if (wantPlay && cur && !fading && next && m) [self blend:(m[@"len"] ? [m[@"len"] intValue] : 5000) / pace plan:m];
}

/** After a mix, brings the new song back to its own tempo over 8 seconds. */
- (void)settle {
    double r = [self rate];
    ease += .05;
    if (!cur || !wantPlay) { mix = nil; return; }
    if (ease >= 1) { mix = nil; [self speed:1]; [self show]; return; }
    [self speed:r + (1 - r) * ease];
    [self later:@selector(settle) ms:400];
}

/** Changes tempo without changing pitch. */
- (void)speed:(double)r { if (cur.enableRate) cur.rate = (float)(r * pace); }

- (float)gain:(NSInteger)i { NSNumber *g = [self item:i][@"g"]; return even && g ? MIN(1, g.floatValue) : 1; }

/** Whether song n should blend into song i, rather than follow it exactly. */
- (BOOL)blends:(NSInteger)i into:(NSInteger)n {
    if ((fade <= 0 && !automix) || n < 0 || n == i) return NO;
    Dict *a = [self item:i], *b = [self item:n];
    if (MAX([a[@"d"] longLongValue], [b[@"d"] longLongValue]) > longest) return NO;
    NSString *al = [NSString stringWithFormat:@"%@", a[@"b"] ?: @""];
    BOOL follows = al.length && [al isEqualToString:[NSString stringWithFormat:@"%@", b[@"b"] ?: @""]] && [b[@"o"] intValue] == [a[@"o"] intValue] + 1;
    return !(seam && follows);
}

- (void)blend:(int)len plan:(Dict *)m {
    [self never:@selector(settle)]; [self never:@selector(begin)]; due = NO;
    mix = m; synced = 0; nudged = NO;
    old = cur; oldVol = [self gain:index];
    cur = next; index = nextIndex; next = nil;
    counted = NO; resumeAt = 0; NOTE(@"blend");
    fading = YES; fadeLen = MAX(1, len); fadeAt = now();
    cur.volume = 0; [cur play];
    if ([self rate] != 1) [self speed:[self rate]];
    [self later:@selector(ramp) ms:0];
    [self armNext]; [self loadArt]; [self remember]; [self show]; [self handOff];
}

- (void)endFade {
    fading = NO;
    [self never:@selector(ramp)];
    [self let:old]; old = nil;
    cur.volume = [self gain:index];
    if (!mix) return;
    if (cur && wantPlay && [self rate] != 1) { ease = 0; [self later:@selector(settle) ms:0]; }
    else { [self speed:1]; mix = nil; }
}

/** Leaves a note for other devices, so they can offer to carry on from here. */
- (void)handOff {
    NSMutableArray *keys = [NSMutableArray array];
    for (NSInteger i = MAX(0, index); i < (NSInteger)queue.count && keys.count < 300; i++) [keys addObject:[self item:i][@"k"] ?: @""];
    NSString *s = [Store json:@{ @"v": @1, @"t": @((long long)([NSDate date].timeIntervalSince1970 * 1000)), @"label": UIDevice.currentDevice.model, @"pos": @([self pos]), @"playing": @(wantPlay), @"q": keys }];
    dispatch_async(dispatch_get_global_queue(QOS_CLASS_UTILITY, 0), ^{ [Store writeOwn:@"now" text:s month:nil]; });
}

// ---- commands from the page

- (void)command:(NSString *)cmd arg:(NSString *)arg {
    id o = [Store parse:[arg dataUsingEncoding:NSUTF8StringEncoding]];
    BOOL d = [o isKindOfClass:[NSDictionary class]], l = [o isKindOfClass:[NSArray class]];
    if (([cmd isEqualToString:@"play"] || [cmd isEqualToString:@"queue"]) && d) {
        [self unchain];
        NSMutableArray *q = [NSMutableArray array];
        for (Dict *x in o[@"q"]) [q addObject:[x mutableCopy]];
        queue = q;
        NSInteger i = [o[@"i"] integerValue];
        if ([cmd isEqualToString:@"play"]) { failures = 0; [self start:i at:[o[@"at"] longLongValue] play:YES]; }
        else { index = i; if (index < 0 || !queue.count) [self clear]; else { [self armNext]; [self push]; } }
        [self saveQueue];
    }
    else if ([cmd isEqualToString:@"toggle"]) [self toggle];
    else if ([cmd isEqualToString:@"next"]) [self skip:1];
    else if ([cmd isEqualToString:@"prev"]) [self back];
    else if ([cmd isEqualToString:@"jump"]) { failures = 0; [self start:arg.integerValue at:0 play:YES]; }
    else if ([cmd isEqualToString:@"seek"]) [self seek:arg.longLongValue];
    else if ([cmd isEqualToString:@"loop"]) {
        loopId = d ? [o[@"i"] longLongValue] : 0; loopA = d ? [o[@"a"] longLongValue] : 0; loopB = d ? [o[@"b"] longLongValue] : 0;
        [self never:@selector(begin)]; due = NO;
        if (fading && loopB > 0) [self endFade];
        [self unchain]; [self armNext]; [self around];
    }
    else if ([cmd isEqualToString:@"tone"] && d) {
        double was = pace; pace = o[@"speed"] ? MAX(.5, MIN(2, [o[@"speed"] doubleValue])) : 1;
        [prefs() setDouble:pace forKey:@"pace"];
        if (pace != was && cur) {
            if (fading) [self endFade];
            [self never:@selector(settle)]; [self never:@selector(begin)]; due = NO; mix = nil; [self unchain];
            if (cur.enableRate) { [self speed:1]; [self armNext]; [self show]; }
            else [self start:index at:[self pos] play:wantPlay]; // this one was opened without a speed control
        }
    }
    else if ([cmd isEqualToString:@"repeat"]) { repeat = arg.intValue; [self armNext]; [self remember]; [self push]; }
    else if ([cmd isEqualToString:@"set"] && d) {
        BOOL was = automix;
        fade = [o[@"fade"] intValue]; seam = [o[@"seam"] boolValue]; even = [o[@"even"] boolValue]; automix = [o[@"auto"] boolValue]; longest = o[@"long"] ? [o[@"long"] longLongValue] : LLONG_MAX;
        NSUserDefaults *p = prefs();
        [p setInteger:fade forKey:@"fade"]; [p setBool:seam forKey:@"seam"]; [p setBool:even forKey:@"even"]; [p setBool:automix forKey:@"auto"]; [p setObject:@(longest) forKey:@"long"];
        if (cur && !fading) cur.volume = [self gain:index];
        if (!was && automix && cur && !cur.playing) cur.enableRate = YES;
        [self armNext];
    }
    else if ([cmd isEqualToString:@"mix"] && l) {
        for (Dict *x in o) for (NSUInteger i = 0; i < queue.count; i++)
            if ([queue[i][@"i"] isEqual:x[@"i"]] && [[self item:i + 1 < queue.count ? i + 1 : 0][@"i"] isEqual:x[@"m"][@"n"]]) queue[i][@"m"] = x[@"m"];
        [self seekNext];
    }
    else if ([cmd isEqualToString:@"gain"] && d) {
        for (NSMutableDictionary *x in queue) if ([x[@"i"] isEqual:o[@"i"]]) x[@"g"] = o[@"g"];
        if (cur && !fading) cur.volume = [self gain:index];
        next.volume = [self gain:nextIndex];
    }
    else if ([cmd isEqualToString:@"sleep"]) { int m = arg.intValue; sleepAt = m > 0 ? [NSDate date].timeIntervalSince1970 * 1000 + m * 60000.0 : 0; [self push]; }
}

// ---- playback

- (NSMutableDictionary *)item:(NSInteger)i { return i >= 0 && i < (NSInteger)queue.count ? queue[i] : nil; }
- (long long)length:(AVAudioPlayer *)p { return (long long)(p.duration * 1000); }
- (long long)pos { return cur ? (long long)(cur.currentTime * 1000) : resumeAt; }

- (AVAudioPlayer *)make:(NSInteger)i {
    NSString *path = [Library path:[[self item:i][@"i"] longLongValue]];
    if (!path) return nil;
    NSError *e = nil;
    AVAudioPlayer *p = [[AVAudioPlayer alloc] initWithContentsOfURL:[NSURL fileURLWithPath:path] error:&e];
    if (!p) { NSLog(@"Runout: can't play %@: %@", path.lastPathComponent, e); return nil; }
    p.delegate = self;
    p.enableRate = automix || pace != 1; // has to be decided before it's prepared
    if (p.enableRate) p.rate = (float)pace;
    p.volume = [self gain:i];
    return [p prepareToPlay] ? p : nil;
}

- (void)let:(AVAudioPlayer *)p { p.delegate = nil; [p stop]; }

- (void)start:(NSInteger)i at:(long long)at play:(BOOL)play {
    if (i < 0 || i >= (NSInteger)queue.count) return;
    [self drop];
    index = i; counted = NO; resumeAt = at; NOTE(@"open"); wantPlay = play && [self focus]; NOTE(@"session");
    cur = [self make:i];
    if (!cur) { [self failed]; return; }
    if (at > 0 && at < [self length:cur]) cur.currentTime = at / 1000.0;
    if (wantPlay) { if ([cur play]) failures = 0; else { [self failed]; return; } }
    NOTE(@"started");
    [self armNext]; [self loadArt]; [self remember]; [self show]; NOTE(@"ready");
    if (play) [self handOff];
}

- (void)failed {
    NSString *name = [self item:index][@"t"] ?: @"";
    BOOL was = wantPlay;
    [self drop]; wantPlay = NO;
    js([NSString stringWithFormat:@"app.failed(%@)", [Store json:name]]);
    if (was && ++failures < 5 && index + 1 < (NSInteger)queue.count) [self start:index + 1 at:0 play:YES];
    else [self show];
}

- (NSInteger)after { return repeat == ONE ? index : index + 1 < (NSInteger)queue.count ? index + 1 : repeat == ALL ? 0 : -1; }

/** The song after this one is opened early, so it can start without a pause. */
- (void)armNext {
    [self dropNext];
    if (!cur || [self looping]) return;
    NSInteger n = [self after];
    if (n < 0) return;
    next = [self make:n]; nextIndex = n;
    if ([self blends:index into:nextIndex]) [self seekNext]; // started by tick, a few seconds early
}

/** Lines the next song up at the point where its plan starts it. */
- (void)seekNext {
    Dict *m = [self plan];
    if (m && next && !chained && !next.playing && [self blends:index into:nextIndex]) next.currentTime = [m[@"from"] doubleValue] / 1000;
}

- (void)audioPlayerDidFinishPlaying:(AVAudioPlayer *)p successfully:(BOOL)ok {
    dispatch_async(dispatch_get_main_queue(), ^{
        if (p == self->old) { self->old = nil; return; }
        if (p != self->cur) return;
        if (ok) [self ended]; else [self failed];
    });
}

- (void)audioPlayerDecodeErrorDidOccur:(AVAudioPlayer *)p error:(NSError *)e {
    dispatch_async(dispatch_get_main_queue(), ^{ if (p == self->cur) [self failed]; else if (p == self->next) [self dropNext]; });
}

- (void)ended {
    if ([self looping]) { [self start:index at:loopA play:YES]; return; }
    if (next) {
        BOOL started = chained;
        NOTE(started ? @"end, next booked" : @"end");
        if (fading) [self endFade];
        [self let:cur];
        cur = next; index = nextIndex; next = nil; chained = NO;
        counted = NO; resumeAt = 0;
        if (!started) { cur.currentTime = 0; [cur play]; }
        NOTE(@"begin");
        [self armNext]; [self loadArt]; [self remember]; [self show]; [self handOff];
        return;
    }
    NSInteger n = [self after];
    if (n >= 0) [self start:n at:0 play:YES];
    else [self start:0 at:0 play:NO]; // end of the queue: rewind and stop
}

- (void)toggle { if (wantPlay) [self pause]; else [self play]; }

- (void)play {
    if (!queue.count || ![self focus]) return;
    if (!cur) { [self start:MAX(0, index) at:resumeAt play:YES]; return; }
    wantPlay = YES;
    if (![cur play]) { [self start:index at:[self pos] play:YES]; return; }
    [self show];
}

- (void)pause {
    resumeAfter = NO;
    if (!wantPlay) return;
    wantPlay = NO;
    [self never:@selector(begin)]; [self never:@selector(tick)]; due = NO;
    [self unchain];
    if (fading) [self endFade];
    if (mix) { [self never:@selector(settle)]; mix = nil; [self speed:1]; }
    [cur pause];
    [self remember]; [self show]; [self handOff];
}

- (void)skip:(NSInteger)by {
    NSInteger n = index + by;
    if (n >= (NSInteger)queue.count) n = repeat == ALL ? 0 : -1;
    if (n >= 0) { failures = 0; [self start:n at:0 play:YES]; }
}

- (void)back { if ([self pos] > 3000 || index <= 0) [self seek:0]; else [self skip:-1]; }

- (void)seek:(long long)p {
    [self unchain];
    p = MAX(0, p); resumeAt = p;
    [cur pause]; // moved while running, it gives the wrong time for a while
    if (cur) cur.currentTime = MIN(p / 1000.0, MAX(0, cur.duration - .05));
    if (wantPlay) [cur play];
    [self remember]; [self show];
}

- (void)dropNext { [self let:next]; next = nil; chained = NO; }

- (void)drop {
    [self dropNext];
    [self never:@selector(begin)]; [self never:@selector(settle)]; due = NO; mix = nil;
    [self endFade];
    [self let:cur]; cur = nil;
}

- (void)clear {
    [self drop]; [queue removeAllObjects]; index = -1; wantPlay = NO; resumeAt = 0;
    [MPNowPlayingInfoCenter defaultCenter].nowPlayingInfo = nil;
    [[AVAudioSession sharedInstance] setActive:NO withOptions:AVAudioSessionSetActiveOptionNotifyOthersOnDeactivation error:nil];
    [self remember]; [self push];
}

// ---- sharing the speaker with other apps

- (BOOL)focus {
    NSError *e = nil;
    BOOL ok = [[AVAudioSession sharedInstance] setActive:YES error:&e];
    if (!ok) NSLog(@"Runout: no sound: %@", e); // on a phone call, say
    return ok;
}

- (void)interrupted:(NSNotification *)n {
    NSDictionary *u = n.userInfo;
    dispatch_async(dispatch_get_main_queue(), ^{
        if ([u[AVAudioSessionInterruptionTypeKey] unsignedIntegerValue] == AVAudioSessionInterruptionTypeBegan) {
            BOOL was = self->wantPlay; [self pause]; self->resumeAfter = was;
        } else if (self->resumeAfter && [u[AVAudioSessionInterruptionOptionKey] unsignedIntegerValue] & AVAudioSessionInterruptionOptionShouldResume) {
            self->resumeAfter = NO; [self play];
        }
    });
}

- (void)rerouted:(NSNotification *)n {
    if ([n.userInfo[AVAudioSessionRouteChangeReasonKey] unsignedIntegerValue] != AVAudioSessionRouteChangeReasonOldDeviceUnavailable) return;
    dispatch_async(dispatch_get_main_queue(), ^{ [self pause]; }); // headphones unplugged
}

/** iOS restarted its sound system: every player is dead. */
- (void)reset {
    dispatch_async(dispatch_get_main_queue(), ^{
        long long at = self->resumeAt; BOOL was = self->wantPlay;
        [[AVAudioSession sharedInstance] setCategory:AVAudioSessionCategoryPlayback error:nil];
        if (self->cur) [self start:self->index at:at play:was];
    });
}

// ---- remembering where we were

- (NSString *)queueFile { return [[Store priv] stringByAppendingPathComponent:@"queue.json"]; }

- (void)saveQueue {
    [[[Store json:queue] dataUsingEncoding:NSUTF8StringEncoding] writeToFile:[self queueFile] options:NSDataWritingAtomic error:nil];
    [self remember];
}

- (void)remember {
    NSUserDefaults *p = prefs();
    [p setInteger:index forKey:@"index"]; [p setInteger:(NSInteger)[self pos] forKey:@"pos"]; [p setInteger:repeat forKey:@"repeat"];
}

// ---- telling the page and the lock screen

- (NSMutableDictionary *)state {
    return [@{ @"i": @(index), @"id": [self item:index][@"i"] ?: @0, @"playing": @(wantPlay), @"pos": @([self pos]), @"dur": @([self length:cur]), @"repeat": @(repeat), @"sleep": @((long long)sleepAt) } mutableCopy];
}

- (NSString *)snapshot {
    NSMutableDictionary *s = [self state]; s[@"q"] = queue;
#ifdef TESTING
    s[@"events"] = events ?: @[]; s[@"now"] = @((long long)now());
#endif
    return [Store json:s]; }

- (void)push { js([NSString stringWithFormat:@"app.state(%@)", [Store json:[self state]]]); }

- (void)show {
    [self push];
    Dict *o = [self item:index];
    if (!o) return;
    NSMutableDictionary *i = [NSMutableDictionary dictionary];
    i[MPMediaItemPropertyTitle] = o[@"t"]; i[MPMediaItemPropertyArtist] = o[@"a"]; i[MPMediaItemPropertyAlbumTitle] = o[@"l"];
    i[MPMediaItemPropertyPlaybackDuration] = @(cur ? cur.duration : [o[@"d"] doubleValue] / 1000);
    i[MPNowPlayingInfoPropertyElapsedPlaybackTime] = @([self pos] / 1000.0);
    i[MPNowPlayingInfoPropertyPlaybackRate] = @(wantPlay ? pace : 0.0);
    if (art && [artName isEqualToString:o[@"c"]]) i[MPMediaItemPropertyArtwork] = art;
    [MPNowPlayingInfoCenter defaultCenter].nowPlayingInfo = i;
    if (wantPlay) [self later:@selector(tick) ms:200];
}

- (void)loadArt {
    NSString *name = [self item:index][@"c"];
    if (![name isKindOfClass:[NSString class]] || !name.length || [name isEqualToString:artName]) return;
    dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{
        NSData *d = [Library art:name];
        UIImage *im = d ? [UIImage imageWithData:d] : nil;
        dispatch_async(dispatch_get_main_queue(), ^{
            if (![name isEqual:[self item:self->index][@"c"]]) return;
            self->artName = name;
            self->art = im ? [[MPMediaItemArtwork alloc] initWithBoundsSize:im.size requestHandler:^UIImage *(CGSize s) { return im; }] : nil;
            [self show];
        });
    });
}

@end
