// Runout for iPhone. The screens are the same page the other versions use (assets/); this supplies files, sound and storage.
#import <Foundation/Foundation.h>
#import <UIKit/UIKit.h>

typedef NSDictionary<NSString *, id> Dict;

/** Likes, playlists, edits and plays. Same layout as the other versions, so a synced folder works between them. */
@interface Store : NSObject
+ (NSString *)root;                       // the music folder
+ (NSString *)shared;                     // the Crate folder inside it
+ (NSString *)priv;                       // the app's own storage
+ (NSString *)device;
+ (void)useFolder:(NSURL *)url;           // a folder from another app, such as a sync tool; nil for Runout's own
+ (void)openFolder;                       // reopens that folder after a restart
+ (NSString *)folderName;                 // nil when it's Runout's own
+ (NSString *)readAll;
+ (BOOL)write:(NSString *)json;
+ (NSString *)readDir:(NSString *)name;
+ (void)writeOwn:(NSString *)name text:(NSString *)text month:(NSString *)month;
+ (NSString *)lyrics:(NSString *)key;
+ (NSString *)addCover:(NSData *)jpeg;
+ (NSString *)waiting;                    // pictures found online, until someone picks them
+ (BOOL)keepCovers:(NSString *)names;     // moves those in with the music
+ (BOOL)saveLyrics:(NSString *)json of:(NSString *)key;
+ (void)logPlay:(NSString *)key;
+ (NSArray *)plays;                       // [[number, key, time], ...] not yet taken by the page
+ (void)tookPlays:(long long)last;
+ (NSString *)hash:(NSData *)data;        // first 16 hex digits of SHA-1
+ (NSString *)json:(id)object;
+ (id)parse:(NSData *)data;
@end

/** The audio files in the music folder, with their tags and cover art. Files are never changed. */
@interface Library : NSObject
+ (NSString *)query;
+ (void)scan:(void (^)(BOOL changed))done;
+ (NSString *)path:(long long)song;       // nil if it's gone
+ (NSData *)art:(NSString *)name;         // JPEG, or nil
@end

/** Plays the queue. Everything here runs on the main thread. */
@interface Player : NSObject
+ (Player *)one;
- (void)command:(NSString *)cmd arg:(NSString *)arg;
- (NSString *)snapshot;
- (void)remember;
@end

/** Runs code in the page, if it's there. */
void js(NSString *code);
