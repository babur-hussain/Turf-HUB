variable "project_name" {
  type        = string
  description = "Project name prefix"
  default     = "turfhub"
}

variable "environment" {
  type        = string
  description = "Deployment environment"
}

variable "retention_in_days" {
  type        = number
  description = "CloudWatch log retention in days (e.g. 30 for staging, 90 for prod)"
  default     = 30
}

variable "alb_arn_suffix" {
  type        = string
  description = "ARN suffix of the Application Load Balancer for CloudWatch metrics"
}

variable "target_group_arn_suffix" {
  type        = string
  description = "ARN suffix of the Target Group for CloudWatch metrics"
}

variable "sns_alert_topic_arn" {
  type        = string
  description = "SNS Topic ARN for triggering PagerDuty / Ops alerts"
  default     = ""
}
