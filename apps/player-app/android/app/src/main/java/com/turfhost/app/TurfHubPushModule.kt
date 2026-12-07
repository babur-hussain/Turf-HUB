package com.turfhost.app

import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.content.ContextCompat
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.google.firebase.messaging.FirebaseMessaging

class TurfHubPushModule(
  private val reactContext: ReactApplicationContext
) : ReactContextBaseJavaModule(reactContext) {

  init {
    TurfHubPushEventEmitter.attachReactContext(reactContext)
  }

  override fun getName(): String = "TurfHubPush"

  override fun invalidate() {
    TurfHubPushEventEmitter.detachReactContext()
    super.invalidate()
  }

  @ReactMethod
  fun setupChannels(promise: Promise) {
    try {
      TurfHubPushChannelManager.createDefaultChannels(reactContext.applicationContext)
      promise.resolve(true)
    } catch (e: Throwable) {
      promise.reject("CHANNEL_INIT_FAILED", e)
    }
  }

  @ReactMethod
  fun hasPermission(promise: Promise) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      val granted = ContextCompat.checkSelfPermission(
        reactContext,
        Manifest.permission.POST_NOTIFICATIONS
      ) == PackageManager.PERMISSION_GRANTED
      promise.resolve(granted)
    } else {
      promise.resolve(true)
    }
  }

  @ReactMethod
  fun getFcmToken(promise: Promise) {
    try {
      FirebaseMessaging.getInstance().token
        .addOnSuccessListener { token ->
          if (!token.isNullOrBlank()) {
            TurfHubPushEventEmitter.saveLatestToken(reactContext.applicationContext, token)
            promise.resolve(token)
          } else {
            promise.resolve(TurfHubPushEventEmitter.getSavedToken(reactContext.applicationContext))
          }
        }
        .addOnFailureListener { err ->
          val cached = TurfHubPushEventEmitter.getSavedToken(reactContext.applicationContext)
          if (!cached.isNullOrBlank()) {
            promise.resolve(cached)
          } else {
            promise.reject("FCM_TOKEN_ERROR", err.message, err)
          }
        }
    } catch (e: Throwable) {
      promise.reject("FCM_TOKEN_ERROR", e.message, e)
    }
  }

  @ReactMethod
  fun getInitialNotification(promise: Promise) {
    promise.resolve(TurfHubPushEventEmitter.consumePendingInitialNotification())
  }

  @ReactMethod
  fun addListener(eventName: String) {
    // Required for NativeEventEmitter
  }

  @ReactMethod
  fun removeListeners(count: Int) {
    // Required for NativeEventEmitter
  }
}
