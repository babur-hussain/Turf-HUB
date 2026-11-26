output "api_asg_name" {
  value       = aws_autoscaling_group.api.name
  description = "Name of the API Auto Scaling Group"
}

output "worker_asg_name" {
  value       = aws_autoscaling_group.worker.name
  description = "Name of the Worker Auto Scaling Group"
}

output "instance_role_arn" {
  value       = aws_iam_role.ec2_instance.arn
  description = "ARN of the EC2 IAM Instance Role"
}
