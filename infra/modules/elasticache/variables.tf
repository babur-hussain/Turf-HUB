variable "project_name" {
  type        = string
  description = "Project name prefix"
  default     = "turfhub"
}

variable "environment" {
  type        = string
  description = "Deployment environment"
}

variable "node_type" {
  type        = string
  description = "Instance type for Redis nodes (e.g. cache.t4g.micro for staging, cache.t4g.small for prod)"
  default     = "cache.t4g.micro"
}

variable "num_cache_clusters" {
  type        = number
  description = "Number of cache clusters (nodes). 1 for dev/staging, 2 for prod Multi-AZ"
  default     = 2
}

variable "subnet_ids" {
  type        = list(string)
  description = "Private data subnet IDs"
}

variable "security_group_ids" {
  type        = list(string)
  description = "Security groups allowed to access Redis"
}
