output "ses_domain_identity_arn" {
  value       = aws_ses_domain_identity.main.arn
  description = "ARN of the SES Domain Identity"
}

output "api_fqdn" {
  value       = aws_route53_record.api.fqdn
  description = "Fully qualified domain name of the API"
}

output "ses_feedback_sns_topic_arn" {
  value       = aws_sns_topic.ses_feedback.arn
  description = "ARN of SNS topic receiving SES bounces and complaints"
}
