# 1. MongoDB Atlas Connection URI Secret
resource "aws_secretsmanager_secret" "mongo_uri" {
  name        = "${var.project_name}/${var.environment}/mongodb-uri"
  description = "MongoDB Atlas Replica Set connection string"

  recovery_window_in_days = 7

  tags = {
    Project     = var.project_name
    Environment = var.environment
  }
}

# 2. Razorpay Credentials (Key, Secret, Webhook Secret)
resource "aws_secretsmanager_secret" "razorpay" {
  name        = "${var.project_name}/${var.environment}/razorpay"
  description = "Razorpay API credentials and webhook secret"

  recovery_window_in_days = 7

  tags = {
    Project     = var.project_name
    Environment = var.environment
  }
}

# 3. Meta WhatsApp Cloud API Credentials
resource "aws_secretsmanager_secret" "meta_whatsapp" {
  name        = "${var.project_name}/${var.environment}/meta-whatsapp"
  description = "Meta WhatsApp Cloud API system user access token and webhook verify token"

  recovery_window_in_days = 7

  tags = {
    Project     = var.project_name
    Environment = var.environment
  }
}

# 4. Firebase Admin Service Account Credentials
resource "aws_secretsmanager_secret" "firebase" {
  name        = "${var.project_name}/${var.environment}/firebase"
  description = "Firebase Admin JSON service account credentials"

  recovery_window_in_days = 7

  tags = {
    Project     = var.project_name
    Environment = var.environment
  }
}

# 5. Check-in Secret Key (QR HMAC Verification)
resource "aws_secretsmanager_secret" "checkin_secret" {
  name        = "${var.project_name}/${var.environment}/checkin-secret"
  description = "HMAC secret key used for generating and verifying player booking QR check-in tokens"

  recovery_window_in_days = 7

  tags = {
    Project     = var.project_name
    Environment = var.environment
  }
}
