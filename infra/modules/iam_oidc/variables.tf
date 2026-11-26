variable "project_name" {
  type        = string
  description = "Project name prefix"
  default     = "turfhub"
}

variable "github_repo" {
  type        = string
  description = "GitHub repository path (e.g. 'owner/turfhub')"
  default     = "*/*"
}
