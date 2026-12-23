#include <unistd.h>
#import <Cocoa/Cocoa.h>
#import <ApplicationServices/ApplicationServices.h>

static id attribute(AXUIElementRef element, CFStringRef key) {
    CFTypeRef value = NULL;
    AXUIElementCopyAttributeValue(element, key, &value);
    return CFBridgingRelease(value);
}

// 只置前当前 IDEA 实例中唯一匹配的项目窗口，避免激活最近使用的其他工程。
static int focus(int argc, const char **argv) {
    @autoreleasepool {
        if (argc != 4 || !AXIsProcessTrusted()) return 1;
        NSString *name = @(argv[2]);
        if (!name.length || ![@(argv[3]) isAbsolutePath]) return 2;
        for (NSRunningApplication *app in NSWorkspace.sharedWorkspace.runningApplications) {
            if (![app.executableURL.path isEqualToString:@(argv[1])]) continue;
            if (![app.bundleIdentifier hasPrefix:@"com.jetbrains.intellij"]) continue;
            AXUIElementRef ide = AXUIElementCreateApplication(app.processIdentifier);
            AXUIElementSetMessagingTimeout(ide, 0.25);
            __attribute__((objc_precise_lifetime)) NSArray *windows = attribute(ide, kAXWindowsAttribute);
            CFRelease(ide);
            if (!windows.count) return 5;
            AXUIElementRef target = NULL;
            int best = 0;
            BOOL tie = NO;
            NSString *file = @(argv[3]);
            NSCharacterSet *boundaries = [NSCharacterSet characterSetWithCharactersInString:@" []()–—•/"];

            for (id window in windows) {
                AXUIElementRef ref = (__bridge AXUIElementRef)window;
                NSString *title = attribute(ref, kAXTitleAttribute);
                if (![attribute(ref, kAXSubroleAttribute) isEqual:@"AXStandardWindow"]) continue;
                NSString *doc = attribute(ref, kAXDocumentAttribute);
                if ([doc hasPrefix:@"file:"]) doc = [NSURL URLWithString:doc].path;
                BOOL project = [[title componentsSeparatedByCharactersInSet:boundaries] containsObject:name];
                BOOL source = [doc isEqualToString:file];
                if (!project && !source) continue;
                int score = (source ? 8 : 0) + (project ? 4 : 0)
                    + ([title containsString:file.lastPathComponent] ? 2 : 0)
                    + ([attribute(ref, kAXMainAttribute) boolValue] ? 1 : 0);
                if (score < best) continue;
                tie = score == best;
                best = score;
                target = ref;
            }
            if (!target) return 2;
            if (tie) return 4;
            AXUIElementSetAttributeValue(target, kAXMinimizedAttribute, kCFBooleanFalse);
            AXUIElementSetAttributeValue(target, kAXMainAttribute, kCFBooleanTrue);
            AXError raised = AXUIElementPerformAction(target, kAXRaiseAction);
            if (raised != kAXErrorSuccess) return 3;
            if (!app.active && ![app activateWithOptions:0]) return 3;
            usleep(80000);
            return [attribute(target, kAXMainAttribute) boolValue] && app.active ? 0 : 3;
        }
        return 2;
    }
}

int main(int argc, const char **argv) {
    printf("%d\n", focus(argc, argv));
    return 0;
}
