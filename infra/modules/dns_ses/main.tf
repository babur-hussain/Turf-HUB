# Route 53 Public Hosted Zone lookup
data "aws_route53_zone" "primary" {
  name         = var.domain_name
  private_zone = false
}

# 1. API DNS Alias Record (Route 53 -> ALB)
resource "aws_route53_record" "api" {
  zone_id = data.aws_route53_zone.primary.zone_id
  name    = var.api_subdomain
  type    = "A"

  alias {
    name                   = var.alb_dns_name
    zone_id                = var.alb_zone_id
    evaluate_target_health = true
  }
}

# 2. Admin Operations Console DNS Alias Record (Route 53 -> ALB)
resource "aws_route53_record" "admin" {
  count   = var.admin_subdomain != "" ? 1 : 0
  zone_id = data.aws_route53_zone.primary.zone_id
  name    = var.admin_subdomain
  type    = "A"

  alias {
    name                   = var.alb_dns_name
    zone_id                = var.alb_zone_id
    evaluate_target_health = true
  }
}

# 3. Amazon SES Domain Identity
resource "aws_ses_domain_identity" "main" {
  domain = var.domain_name
}

# Easy DKIM Setup
resource "aws_ses_domain_dkim" "main" {
  domain = aws_ses_domain_identity.main.domain
}

resource "aws_route53_record" "dkim" {
  count   = 3
  zone_id = data.aws_route53_zone.primary.zone_id
  name    = "${aws_ses_domain_dkim.main.dkim_tokens[count.index]}._domainkey.${var.domain_name}"
  type    = "CNAME"
  ttl     = 300
  records = ["${aws_ses_domain_dkim.main.dkim_tokens[count.index]}.dkim.amazonses.com"]
}

# 3. Custom MAIL FROM Domain (e.g. mail.turfhub.in)
resource "aws_ses_domain_mail_from" "main" {
  domain           = aws_ses_domain_identity.main.domain
  mail_from_domain = "mail.${var.domain_name}"
}

# MX Record for custom MAIL FROM
resource "aws_route53_record" "ses_mail_from_mx" {
  zone_id = data.aws_route53_zone.primary.zone_id
  name    = aws_ses_domain_mail_from.main.mail_from_domain
  type    = "MX"
  ttl     = 300
  records = ["10 feedback-smtp.ap-south-1.amazonses.com"]
}

# SPF TXT Record for custom MAIL FROM
resource "aws_route53_record" "ses_mail_from_txt" {
  zone_id = data.aws_route53_zone.primary.zone_id
  name    = aws_ses_domain_mail_from.main.mail_from_domain
  type    = "TXT"
  ttl     = 300
  records = ["v=spf1 include:amazonses.com ~all"]
}

# 4. DMARC TXT Record
resource "aws_route53_record" "dmarc" {
  zone_id = data.aws_route53_zone.primary.zone_id
  name    = "_dmarc.${var.domain_name}"
  type    = "TXT"
  ttl     = 300
  records = ["v=DMARC1; p=reject; rua=mailto:dmarc-reports@${var.domain_name}; pct=100; aspf=r;"]
}

# 5. SNS Topic for SES Bounces and Complaints
resource "aws_sns_topic" "ses_feedback" {
  name = "turfhub-ses-feedback"
}

resource "aws_ses_identity_notification_topic" "bounce" {
  topic_arn                = aws_sns_topic.ses_feedback.arn
  notification_type        = "Bounce"
  identity                 = aws_ses_domain_identity.main.domain
  include_original_headers = true
}

resource "aws_ses_identity_notification_topic" "complaint" {
  topic_arn                = aws_sns_topic.ses_feedback.arn
  notification_type        = "Complaint"
  identity                 = aws_ses_domain_identity.main.domain
  include_original_headers = true
}
