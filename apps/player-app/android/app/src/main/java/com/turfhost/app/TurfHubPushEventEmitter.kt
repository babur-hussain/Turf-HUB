package com.turfhost.app

import android.content.Intent
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.WritableMap
import com.facebook.react.modules.core.DeviceEventManagerModule
import org.json.JSONObject

object TurfHubPushEventEmitter {
  const val EXTRA_PUSH_PAYLOAD = "turfhub_push_payload"
  private const val PREFS_NAME = "turfhub_push_prefs"
  private const val KEY_LATEST_FCM_TOKEN = "latest_fcm_token"

  @Volatile
  private var reactContext: ReactApplicationContext? = null

  @Volatile
  private var pendingInitialPayload: String? = null

  fun attachReactContext(context: ReactApplicationContext) {
    reactContext = context
  }

  fun detachReactContext() {
    reactContext = null
  }

  fun saveLatestToken(context: android.content.Context, token: String) {
    context.getSharedPreferences(PREFS_NAME, android.content.Context.MODE_PRIVATE)
      .edit()
      .putString(KEY_LATEST_FCM_TOKEN, token)
      .apply()
  }

  fun getSavedToken(context: android.content.Context): String? {
    return context.getSharedPreferences(PREFS_NAME, android.content.Context.MODE_PRIVATE)
      .getString(KEY_LATEST_FCM_TOKEN, null)
  }

  fun emitTokenRefresh(token: String) {
    val map = Arguments.createMap().apply {
      putString("token", token)
    }
    emitEvent("TurfHubPushTokenRefresh", map)
  }

  fun emitMessageReceived(payloadJson: String) {
    val map = jsonToWritableMap(payloadJson)
    emitEvent("TurfHubPushMessageReceived", map)
  }

  fun handleIntent(intent: Intent?, isColdStart: Boolean) {
    if (intent == null) return

    var rawPayload = intent.getStringExtra(EXTRA_PUSH_PAYLOAD)
    if (rawPayload.isNullOrBlank()) {
      // Handle system tray launch when notification had notification+data payload
      val extras = intent.extras
      val deepLink = extras?.getString("deepLink")
      val bookingId = extras?.getString("bookingId")
      val matchId = extras?.getString("matchId")
      val venueId = extras?.getString("venueId")
      val slotId = extras?.getString("slotId")
      val date = extras?.getString("date")

      if (!deepLink.isNullOrBlank() || !bookingId.isNullOrBlank() || !matchId.isNullOrBlank() || !venueId.isNullOrBlank()) {
        val dataJson = JSONObject().apply {
          if (!bookingId.isNullOrBlank()) put("bookingId", bookingId)
          if (!matchId.isNullOrBlank()) put("matchId", matchId)
          if (!venueId.isNullOrBlank()) put("venueId", venueId)
          if (!slotId.isNullOrBlank()) put("slotId", slotId)
          if (!date.isNullOrBlank()) put("date", date)
        }
        rawPayload = JSONObject().apply {
          put("deepLink", deepLink ?: "")
          put("data", dataJson)
        }.toString()
      }
    }

    if (rawPayload.isNullOrBlank()) return

    if (isColdStart || reactContext == null) {
      pendingInitialPayload = rawPayload
    } else {
      val map = jsonToWritableMap(rawPayload)
      emitEvent("TurfHubPushNotificationOpened", map)
    }
    intent.removeExtra(EXTRA_PUSH_PAYLOAD)
  }

  fun consumePendingInitialNotification(): WritableMap? {
    val raw = pendingInitialPayload ?: return null
    pendingInitialPayload = null
    return jsonToWritableMap(raw)
  }

  private fun emitEvent(eventName: String, params: WritableMap) {
    val ctx = reactContext ?: return
    if (!ctx.hasActiveReactInstance()) return
    try {
      ctx
        .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
        .emit(eventName, params)
    } catch (_: Throwable) {
      // Ignore transient bridge lifecycle errors
    }
  }

  private fun jsonToWritableMap(raw: String): WritableMap {
    val result = Arguments.createMap()
    try {
      val json = JSONObject(raw)
      if (json.has("title")) result.putString("title", json.optString("title"))
      if (json.has("body")) result.putString("body", json.optString("body"))
      if (json.has("deepLink")) result.putString("deepLink", json.optString("deepLink"))
      val dataObj = json.optJSONObject("data")
      val dataMap = Arguments.createMap()
      if (dataObj != null) {
        val keys = dataObj.keys()
        while (keys.hasNext()) {
          val k = keys.next()
          dataMap.putString(k, dataObj.optString(k))
        }
      }
      result.putMap("data", dataMap)
    } catch (_: Throwable) {
      // Fallback empty map
    }
    return result
  }
}
