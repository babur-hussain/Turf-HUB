output "redis_primary_endpoint" {
  value       = aws_elasticache_replication_group.redis.primary_endpoint_address
  description = "Primary endpoint address for write operations"
}

output "redis_reader_endpoint" {
  value       = aws_elasticache_replication_group.redis.reader_endpoint_address
  description = "Reader endpoint address for read scaling"
}

output "redis_port" {
  value       = aws_elasticache_replication_group.redis.port
  description = "Redis connection port"
}
