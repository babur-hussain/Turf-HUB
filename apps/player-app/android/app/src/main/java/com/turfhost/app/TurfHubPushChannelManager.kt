package com.turfhost.app

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.media.AudioAttributes
import android.media.RingtoneManager
import android.os.Build

object TurfHubPushChannelManager {
  const val DEFAULT_CHANNEL_ID = "bookings_channel"

  fun createDefaultChannels(context: Context) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return

    val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
      ?: return

    val soundUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)
    val audioAttributes = AudioAttributes.Builder()
      .setUsage(AudioAttributes.USAGE_NOTIFICATION)
      .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
      .build()

    val channels = listOf(
      NotificationChannel(
        "bookings_channel",
        "Booking Confirmations & Updates",
        NotificationManager.IMPORTANCE_HIGH
      ).apply {
        description = "Instant booking confirmations, slot waitlist releases, and cancellations"
        enableVibration(true)
        vibrationPattern = longArrayOf(0, 250, 200, 250)
        setSound(soundUri, audioAttributes)
      },
      NotificationChannel(
        "reminders",
        "Match Reminders",
        NotificationManager.IMPORTANCE_HIGH
      ).apply {
        description = "Upcoming turf match kickoff reminders"
        enableVibration(true)
        setSound(soundUri, audioAttributes)
      },
      NotificationChannel(
        "reviews_channel",
        "Match Reviews",
        NotificationManager.IMPORTANCE_DEFAULT
      ).apply {
        description = "Post-match rating prompts"
      },
      NotificationChannel(
        "live_scores_channel",
        "Live Match Milestones",
        NotificationManager.IMPORTANCE_DEFAULT
      ).apply {
        description = "Followed live match score alerts"
      },
      NotificationChannel(
        "promotions",
        "Offers & Announcements",
        NotificationManager.IMPORTANCE_DEFAULT
      ).apply {
        description = "Promotional announcements, tournaments, and discounts"
        enableVibration(true)
      },
      NotificationChannel(
        "system",
        "System Alerts",
        NotificationManager.IMPORTANCE_HIGH
      ).apply {
        description = "Important account & platform updates"
      }
    )

    channels.forEach { manager.createNotificationChannel(it) }
  }
}
