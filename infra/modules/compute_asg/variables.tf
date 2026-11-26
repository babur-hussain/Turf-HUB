variable "project_name" {
  type        = string
  description = "Project name prefix"
  default     = "turfhub"
}

variable "environment" {
  type        = string
  description = "Deployment environment"
}

variable "ami_id" {
  type        = string
  description = "AMI ID (Amazon Linux 2023 ARM64 or x86_64)"
  default     = "" # If empty, data source fetches latest AL2023
}

variable "instance_type" {
  type        = string
  description = "EC2 Instance type (e.g. t4g.small for staging, c6g.large for prod)"
  default     = "t4g.small"
}

variable "subnet_ids" {
  type        = list(string)
  description = "Private application subnet IDs for ASG"
}

variable "security_group_ids" {
  type        = list(string)
  description = "Security groups associated with the EC2 instances"
}

variable "target_group_arn" {
  type        = string
  description = "ALB Target Group ARN to attach API instances to"
}

variable "api_min_size" {
  type        = number
  default     = 2
}

variable "api_max_size" {
  type        = number
  default     = 10
}

variable "api_desired_capacity" {
  type        = number
  default     = 2
}

variable "worker_min_size" {
  type        = number
  default     = 1
}

variable "worker_max_size" {
  type        = number
  default     = 4
}

variable "worker_desired_capacity" {
  type        = number
  default     = 1
}
