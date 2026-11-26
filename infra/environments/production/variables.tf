variable "aws_region" {
  type        = string
  default     = "ap-south-1"
  description = "AWS Region"
}

variable "project_name" {
  type        = string
  default     = "turfhub"
  description = "Project name prefix"
}

variable "domain_name" {
  type        = string
  description = "Primary domain name (e.g. turfhub.in)"
}

variable "api_subdomain" {
  type        = string
  default     = "api.turfhub.in"
  description = "Public API subdomain"
}

variable "admin_subdomain" {
  type        = string
  default     = "admin.turfhub.in"
  description = "Admin Operations Console subdomain"
}

variable "certificate_arn" {
  type        = string
  description = "ACM TLS Certificate ARN for production domain"
}

variable "github_repo" {
  type        = string
  description = "GitHub repository path (e.g. turfhub/turfhub-api)"
}

variable "sns_alert_topic_arn" {
  type        = string
  default     = ""
  description = "SNS Topic ARN for PagerDuty / On-call alert notifications"
}
