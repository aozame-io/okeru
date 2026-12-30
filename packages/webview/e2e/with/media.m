// The camera, the microphone and the screen that WebKit has for its own tests, for a Mac without any. The test puts this beside the app
// (DYLD_INSERT_LIBRARIES): the app itself is the one that is published. With them the Mac does not ask the person, but the app is asked.
#import <WebKit/WebKit.h>
#import <objc/runtime.h>

@interface WKPreferences (OfWebKit)
- (void)_setMockCaptureDevicesEnabled:(BOOL)enabled;
- (void)_setMockCaptureDevicesPromptEnabled:(BOOL)enabled;
@end

@implementation WKWebView (Okeru)
- (instancetype)okeru_initWithFrame:(CGRect)frame configuration:(WKWebViewConfiguration *)configuration {
  [configuration.preferences _setMockCaptureDevicesEnabled:YES];
  [configuration.preferences _setMockCaptureDevicesPromptEnabled:YES];
  return [self okeru_initWithFrame:frame configuration:configuration];
}
+ (void)load {
  Method own = class_getInstanceMethod(self, @selector(okeru_initWithFrame:configuration:));
  method_exchangeImplementations(class_getInstanceMethod(self, @selector(initWithFrame:configuration:)), own);
}
@end
