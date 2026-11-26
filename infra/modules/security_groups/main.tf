# 1. ALB Security Group
resource "aws_security_group" "alb" {
  name        = "${var.project_name}-${var.environment}-alb-sg"
  description = "Security group for Public Application Load Balancer"
  vpc_id      = var.vpc_id

  # Ingress HTTP (redirected to HTTPS)
  ingress {
    description = "Allow inbound HTTP from internet"
    from_port   = 80
    to_port     = 80
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }

  # Ingress HTTPS
  ingress {
    description = "Allow inbound HTTPS from internet"
    from_port   = 443
    to_port     = 443
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }

  # Egress to App Instances on port 4000
  egress {
    description     = "Allow outbound to API instances on port 4000"
    from_port       = 4000
    to_port         = 4000
    protocol        = "tcp"
    security_groups = [aws_security_group.app_asg.id]
  }

  tags = {
    Name        = "${var.project_name}-${var.environment}-alb-sg"
    Project     = var.project_name
    Environment = var.environment
  }
}

# 2. EC2 App ASG Security Group
resource "aws_security_group" "app_asg" {
  name        = "${var.project_name}-${var.environment}-app-asg-sg"
  description = "Security group for EC2 API & Worker instances"
  vpc_id      = var.vpc_id

  # Ingress port 4000 strictly from ALB Security Group
  ingress {
    description     = "Inbound API traffic strictly from ALB"
    from_port       = 4000
    to_port         = 4000
    protocol        = "tcp"
    security_groups = [] # Self-referencing resolved below via separate rule to prevent cycles
  }

  # Egress HTTPS (Outbound calls to MongoDB Atlas, Razorpay, Meta WhatsApp, AWS SES & Secrets Manager)
  egress {
    description = "Outbound HTTPS for external APIs and AWS Services"
    from_port   = 443
    to_port     = 443
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }

  # Egress DNS (UDP 53)
  egress {
    description = "Outbound DNS resolution"
    from_port   = 53
    to_port     = 53
    protocol    = "udp"
    cidr_blocks = ["0.0.0.0/0"]
  }

  # Egress DNS (TCP 53)
  egress {
    description = "Outbound DNS resolution TCP"
    from_port   = 53
    to_port     = 53
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }

  # Egress to ElastiCache Redis
  egress {
    description     = "Outbound to ElastiCache Redis"
    from_port       = 6379
    to_port         = 6379
    protocol        = "tcp"
    security_groups = [aws_security_group.redis.id]
  }

  tags = {
    Name        = "${var.project_name}-${var.environment}-app-asg-sg"
    Project     = var.project_name
    Environment = var.environment
  }
}

# Rule linking ALB to App ASG (avoids circular dependency)
resource "aws_security_group_rule" "alb_to_app" {
  type                     = "ingress"
  from_port                = 4000
  to_port                  = 4000
  protocol                 = "tcp"
  source_security_group_id = aws_security_group.alb.id
  security_group_id        = aws_security_group.app_asg.id
  description              = "Allow traffic from ALB on port 4000"
}

# 3. ElastiCache Redis Security Group
resource "aws_security_group" "redis" {
  name        = "${var.project_name}-${var.environment}-redis-sg"
  description = "Security group for ElastiCache Redis cluster"
  vpc_id      = var.vpc_id

  # Ingress port 6379 strictly from App ASG
  ingress {
    description     = "Inbound Redis from API & Worker instances"
    from_port       = 6379
    to_port         = 6379
    protocol        = "tcp"
    security_groups = [aws_security_group.app_asg.id]
  }

  # No outbound rules needed (Redis doesn't initiate egress)
  tags = {
    Name        = "${var.project_name}-${var.environment}-redis-sg"
    Project     = var.project_name
    Environment = var.environment
  }
}
