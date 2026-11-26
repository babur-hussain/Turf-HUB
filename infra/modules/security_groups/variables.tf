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
  description = "ID of the VPC"
}
