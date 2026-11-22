# Notifications Module

## Purpose & Scope

Delivers multi-channel notifications to players and turf owners:

- Firebase Cloud Messaging (FCM) push notifications for mobile app users.
- SMS / WhatsApp alerts via Twilio or Gupshup for booking confirmations.
- Asynchronous BullMQ background worker queues for reliable retries.
