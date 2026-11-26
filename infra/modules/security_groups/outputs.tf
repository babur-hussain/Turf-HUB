output "alb_security_group_id" {
  value       = aws_security_group.alb.id
  description = "Security group ID of the Application Load Balancer"
}

output "app_asg_security_group_id" {
  value       = aws_security_group.app_asg.id
  description = "Security group ID of the EC2 API and Worker instances"
}

output "redis_security_group_id" {
  value       = aws_security_group.redis.id
  description = "Security group ID of ElastiCache Redis"
}
