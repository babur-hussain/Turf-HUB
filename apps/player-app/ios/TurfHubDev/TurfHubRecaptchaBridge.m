#import <React/RCTBridgeModule.h>

@interface RCT_EXTERN_MODULE(TurfHubRecaptcha, NSObject)

RCT_EXTERN_METHOD(verify:(NSString *)firebaseConfigJson
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)

@end
