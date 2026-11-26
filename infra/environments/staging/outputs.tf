output "alb_dns_name" {
  value       = module.alb.alb_dns_name
  description = "Public DNS name of the Staging Application Load Balancer"
}

output "nat_gateway_eips" {
  value       = module.vpc.nat_gateway_eips
  description = "NAT Gateway Elastic IPs to whitelist in MongoDB Atlas Network Access"
}

output "redis_endpoint" {
  value       = module.elasticache.redis_primary_endpoint
  description = "Staging ElastiCache Redis Primary Endpoint"
}
