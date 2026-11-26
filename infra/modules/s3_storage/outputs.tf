output "kyc_bucket_name" {
  value       = aws_s3_bucket.kyc.id
  description = "Name of the KYC documents bucket"
}

output "kyc_bucket_arn" {
  value       = aws_s3_bucket.kyc.arn
  description = "ARN of the KYC documents bucket"
}

output "assets_bucket_name" {
  value       = aws_s3_bucket.assets.id
  description = "Name of the public assets bucket"
}

output "assets_cdn_domain" {
  value       = aws_cloudfront_distribution.assets_cdn.domain_name
  description = "CloudFront domain name for public assets"
}

output "exports_bucket_name" {
  value       = aws_s3_bucket.exports.id
  description = "Name of the temporary exports and reports bucket"
}
