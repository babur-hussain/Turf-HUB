output "alb_arn" {
  value       = aws_lb.main.arn
  description = "ARN of the Application Load Balancer"
}

output "alb_dns_name" {
  value       = aws_lb.main.dns_name
  description = "DNS name of the Application Load Balancer"
}

output "alb_zone_id" {
  value       = aws_lb.main.zone_id
  description = "Canonical hosted zone ID of the ALB (for Route 53 alias records)"
}

output "target_group_arn" {
  value       = aws_lb_target_group.api.arn
  description = "ARN of the API Target Group"
}
