variable "project_name" {
  type        = string
  description = "Project name prefix"
  default     = "turfhub"
}

variable "environment" {
  type        = string
  description = "Deployment environment"
}

variable "alb_arn" {
  type        = string
  description = "ARN of the Application Load Balancer to associate WAF with"
}

variable "action_mode" {
  type        = string
  description = "WAF action mode: 'count' for staging/tuning, 'block' for production"
  default     = "count"
}
