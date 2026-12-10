# Add project specific ProGuard rules here.
# For more details, see http://developer.android.com/guide/developing/tools/proguard.html

# React Native & TurboModules
-keep class com.facebook.react.turbomodule.** { *; }
-keep class com.facebook.react.bridge.** { *; }
-keep class com.facebook.react.uimanager.** { *; }
-keep class com.facebook.react.common.** { *; }
-keep class com.facebook.react.module.annotations.** { *; }

# React Native Reanimated & Worklets
-keep class com.swmansion.reanimated.** { *; }
-keep class com.swmansion.worklets.** { *; }

# React Native Gesture Handler & Screens
-keep class com.swmansion.gesturehandler.** { *; }
-keep class com.swmansion.rnscreens.** { *; }

# React Native SVG
-keep class com.horcrux.svg.** { *; }

# Firebase Core & Auth
-keepattributes *Annotation*
-keepattributes Signature
-keepattributes InnerClasses
-keepattributes EnclosingMethod

-keep class com.google.firebase.** { *; }
-dontwarn com.google.firebase.**
-keep class com.google.android.gms.** { *; }
-dontwarn com.google.android.gms.**

# Google Sign-In
-keep class com.reactnativegooglesignin.** { *; }

# Expo Modules & Native Adapters
-keep class expo.modules.** { *; }
-dontwarn expo.modules.**
-keep class expo.modules.securestore.** { *; }
-keep class expo.modules.location.** { *; }

# Keep line numbers for Sentry / Crashlytics / Google Play Vitals stacktraces
-keepattributes SourceFile,LineNumberTable

# Native Firebase Push Bridge & Messaging Service
-keep class com.turfhost.app.TurfHubPushModule { *; }
-keep class com.turfhost.app.TurfHubPushPackage { *; }
-keep class com.turfhost.app.TurfHubPushEventEmitter { *; }
-keep class com.turfhost.app.TurfHubPushChannelManager { *; }
-keep class com.turfhost.app.TurfHubFirebaseMessagingService { *; }

# Native In-App Firebase reCAPTCHA Bridge
-keep class com.turfhost.app.TurfHubRecaptchaModule { *; }
-keep class com.turfhost.app.TurfHubRecaptchaPackage { *; }
-keepclassmembers class com.turfhost.app.TurfHubRecaptchaModule$** {
  @android.webkit.JavascriptInterface <methods>;
}
-keepattributes JavascriptInterface
