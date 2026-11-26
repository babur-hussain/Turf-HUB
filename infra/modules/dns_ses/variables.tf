variable "domain_name" {
  type        = string
  description = "Top level domain name (e.g. turfhub.in)"
}

variable "api_subdomain" {
  type        = string
  description = "Subdomain for the API (e.g. api.turfhub.in or staging-api.turfhub.in)"
}

variable "admin_subdomain" {
  type        = string
  default     = ""
  description = "Subdomain for the Admin Operations Console (e.g. admin.turfhub.in)"
}

variable "alb_dns_name" {
  type        = string
  description = "DNS name of the Application Load Balancer"
}

variable "alb_zone_id" {
  type        = string
  description = "Hosted zone ID of the Application Load Balancer"
}
