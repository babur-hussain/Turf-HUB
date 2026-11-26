output "api_fqdn" {
  value       = module.dns_ses.api_fqdn
  description = "Fully qualified public domain name of the Production API"
}

output "nat_gateway_eips" {
  value       = module.vpc.nat_gateway_eips
  description = "Static NAT Gateway Elastic IPs (Add to MongoDB Atlas Network Access whitelist)"
}

output "redis_primary_endpoint" {
  value       = module.elasticache.redis_primary_endpoint
  description = "Production ElastiCache Redis Primary Endpoint"
}

output "assets_cdn_domain" {
  value       = module.s3_storage.assets_cdn_domain
  description = "CloudFront CDN domain name for public static assets"
}

output "github_actions_production_role_arn" {
  value       = module.iam_oidc.production_role_arn
  description = "IAM Role ARN to configure in GitHub Actions for production deployments"
}
