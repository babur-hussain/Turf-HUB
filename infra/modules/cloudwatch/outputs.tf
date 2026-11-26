output "api_log_group_name" {
  value       = aws_cloudwatch_log_group.api.name
  description = "Name of the API CloudWatch Log Group"
}

output "dashboard_name" {
  value       = aws_cloudwatch_dashboard.overview.dashboard_name
  description = "Name of the CloudWatch Overview Dashboard"
}
