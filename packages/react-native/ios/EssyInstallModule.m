#import <Foundation/Foundation.h>
#import <React/RCTBridgeModule.h>

// EssyInstall.swift. Declared here, because where Xcode puts its own header depends on how the app builds its pods.
@interface EssyInstallReader : NSObject
+ (void)readWithAppleAds:(BOOL)appleAds applePostbacks:(BOOL)applePostbacks done:(void (^)(NSDictionary<NSString *, id> *_Nullable facts))done;
@end

@interface EssyInstallModule : NSObject <RCTBridgeModule>
@end

@implementation EssyInstallModule

RCT_EXPORT_MODULE(EssyInstall)

+ (BOOL)requiresMainQueueSetup
{
  return NO;
}

RCT_EXPORT_METHOD(read : (NSDictionary *)options resolve : (RCTPromiseResolveBlock)resolve reject : (RCTPromiseRejectBlock)reject)
{
  [EssyInstallReader readWithAppleAds:[options[@"appleAds"] isEqual:@YES]
                          applePostbacks:[options[@"applePostbacks"] isEqual:@YES]
                                    done:^(NSDictionary<NSString *, id> *facts) {
                                      resolve(facts);
                                    }];
}

@end
