output "staging_role_arn" {
  value       = aws_iam_role.github_staging.arn
  description = "ARN of the IAM role for GitHub Actions staging deploys"
}

output "production_role_arn" {
  value       = aws_iam_role.github_production.arn
  description = "ARN of the IAM role for GitHub Actions production deploys"
}
