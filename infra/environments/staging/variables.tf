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

variable "certificate_arn" {
  type        = string
  default     = ""
  description = "ACM TLS Certificate ARN for staging domain"
}
