variable "project_name" {
  type        = string
  description = "Project name prefix"
  default     = "turfhub"
}

variable "environment" {
  type        = string
  description = "Deployment environment"
}

variable "vpc_id" {
  type        = string
  description = "VPC ID"
}

variable "public_subnet_ids" {
  type        = list(string)
  description = "Public subnet IDs where the ALB will be deployed"
}

variable "security_group_ids" {
  type        = list(string)
  description = "Security groups associated with the ALB"
}

variable "certificate_arn" {
  type        = string
  description = "ARN of the ACM TLS Certificate for HTTPS listener"
  default     = ""
}
