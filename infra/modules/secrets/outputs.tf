output "mongo_uri_secret_arn" {
  value       = aws_secretsmanager_secret.mongo_uri.arn
  description = "ARN of MongoDB URI secret"
}

output "razorpay_secret_arn" {
  value       = aws_secretsmanager_secret.razorpay.arn
  description = "ARN of Razorpay credentials secret"
}

output "meta_whatsapp_secret_arn" {
  value       = aws_secretsmanager_secret.meta_whatsapp.arn
  description = "ARN of Meta WhatsApp credentials secret"
}

output "firebase_secret_arn" {
  value       = aws_secretsmanager_secret.firebase.arn
  description = "ARN of Firebase Admin credentials secret"
}

output "checkin_secret_arn" {
  value       = aws_secretsmanager_secret.checkin_secret.arn
  description = "ARN of Check-in HMAC secret"
}
