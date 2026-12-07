package com.turfhost.app

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.media.RingtoneManager
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import org.json.JSONObject

class TurfHubFirebaseMessagingService : FirebaseMessagingService() {

  override fun onNewToken(token: String) {
    super.onNewToken(token)
    TurfHubPushEventEmitter.saveLatestToken(applicationContext, token)
    TurfHubPushEventEmitter.emitTokenRefresh(token)
  }

  override fun onMessageReceived(remoteMessage: RemoteMessage) {
    super.onMessageReceived(remoteMessage)
    TurfHubPushChannelManager.createDefaultChannels(applicationContext)

    val data = remoteMessage.data
    val title = remoteMessage.notification?.title ?: data["title"] ?: "Turf Host"
    val body = remoteMessage.notification?.body ?: data["body"] ?: ""
    val channelId = data["androidChannelId"]
      ?.takeIf { it.isNotBlank() }
      ?: remoteMessage.notification?.channelId
      ?: TurfHubPushChannelManager.DEFAULT_CHANNEL_ID
    val deepLink = data["deepLink"] ?: ""

    val payloadJson = JSONObject().apply {
      put("title", title)
      put("body", body)
      put("deepLink", deepLink)
      val dataJson = JSONObject()
      data.forEach { (k, v) -> dataJson.put(k, v) }
      put("data", dataJson)
    }.toString()

    TurfHubPushEventEmitter.emitMessageReceived(payloadJson)

    val launchIntent = Intent(this, MainActivity::class.java).apply {
      flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
      putExtra(TurfHubPushEventEmitter.EXTRA_PUSH_PAYLOAD, payloadJson)
    }

    val requestCode = (System.currentTimeMillis() and 0xfffffff).toInt()
    val pendingIntent = PendingIntent.getActivity(
      this,
      requestCode,
      launchIntent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )

    val soundUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)
    val accentColor = ContextCompat.getColor(this, R.color.colorPrimary)

    val notification = NotificationCompat.Builder(this, channelId)
      .setSmallIcon(R.mipmap.ic_launcher)
      .setColor(accentColor)
      .setContentTitle(title)
      .setContentText(body)
      .setStyle(NotificationCompat.BigTextStyle().bigText(body))
      .setAutoCancel(true)
      .setSound(soundUri)
      .setPriority(NotificationCompat.PRIORITY_HIGH)
      .setContentIntent(pendingIntent)
      .build()

    val manager = NotificationManagerCompat.from(this)
    if (android.os.Build.VERSION.SDK_INT < 33 ||
      ContextCompat.checkSelfPermission(
        this,
        android.Manifest.permission.POST_NOTIFICATIONS
      ) == android.content.pm.PackageManager.PERMISSION_GRANTED
    ) {
      val notificationId = (data["collapseKey"] ?: remoteMessage.messageId ?: requestCode.toString()).hashCode()
      manager.notify(notificationId, notification)
    }
  }
}
