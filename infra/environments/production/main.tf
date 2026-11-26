terraform {
  required_version = ">= 1.5.0"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
  }

  backend "s3" {
    bucket         = "turfhub-terraform-state-ap-south-1"
    key            = "production/terraform.tfstate"
    region         = "ap-south-1"
    dynamodb_table = "turfhub-terraform-locks"
    encrypt        = true
  }
}

provider "aws" {
  region = var.aws_region

  default_tags {
    tags = {
      Project     = "TurfHub"
      Environment = "production"
      ManagedBy   = "Terraform"
    }
  }
}

# 1. Multi-AZ VPC & Dual NAT Gateways
module "vpc" {
  source = "../../modules/vpc"

  project_name       = var.project_name
  environment        = "production"
  vpc_cidr           = "10.0.0.0/16"
  single_nat_gateway = false # Redundant NAT Gateway per AZ
}

# 2. Security Groups
module "security_groups" {
  source = "../../modules/security_groups"

  project_name = var.project_name
  environment  = "production"
  vpc_id       = module.vpc.vpc_id
}

# 3. S3 Storage & Assets CloudFront
module "s3_storage" {
  source = "../../modules/s3_storage"

  project_name = var.project_name
  environment  = "production"
  aws_region   = var.aws_region
}

# 4. Multi-AZ ElastiCache Redis
module "elasticache" {
  source = "../../modules/elasticache"

  project_name       = var.project_name
  environment        = "production"
  node_type          = "cache.t4g.small"
  num_cache_clusters = 2 # Multi-AZ Primary + Replica
  subnet_ids         = module.vpc.private_data_subnet_ids
  security_group_ids = [module.security_groups.redis_security_group_id]
}

# 5. Production Application Load Balancer
module "alb" {
  source = "../../modules/alb"

  project_name       = var.project_name
  environment        = "production"
  vpc_id             = module.vpc.vpc_id
  public_subnet_ids  = module.vpc.public_subnet_ids
  security_group_ids = [module.security_groups.alb_security_group_id]
  certificate_arn    = var.certificate_arn
}

# 6. WAF (Enforcing BLOCK Mode in Production)
module "waf" {
  source = "../../modules/waf"

  project_name = var.project_name
  environment  = "production"
  alb_arn      = module.alb.alb_arn
  action_mode  = "block" # Strictly enforce and block malicious traffic
}

# 7. Multi-AZ Auto Scaling Groups (API & Dedicated Worker)
module "compute_asg" {
  source = "../../modules/compute_asg"

  project_name            = var.project_name
  environment             = "production"
  instance_type           = "t4g.medium"
  subnet_ids              = module.vpc.private_app_subnet_ids
  security_group_ids      = [module.security_groups.app_asg_security_group_id]
  target_group_arn        = module.alb.target_group_arn
  api_min_size            = 2
  api_max_size            = 10
  api_desired_capacity    = 2
  worker_min_size         = 1
  worker_max_size         = 4
  worker_desired_capacity = 1
}

# 8. Secrets Manager
module "secrets" {
  source = "../../modules/secrets"

  project_name = var.project_name
  environment  = "production"
}

# 9. Route 53 DNS & SES Email
module "dns_ses" {
  source = "../../modules/dns_ses"

  domain_name     = var.domain_name
  api_subdomain   = var.api_subdomain
  admin_subdomain = var.admin_subdomain
  alb_dns_name    = module.alb.alb_dns_name
  alb_zone_id     = module.alb.alb_zone_id
}

# 10. CloudWatch Alarms & Dashboards
module "cloudwatch" {
  source = "../../modules/cloudwatch"

  project_name            = var.project_name
  environment             = "production"
  retention_in_days       = 90
  alb_arn_suffix          = module.alb.alb_arn
  target_group_arn_suffix = module.alb.target_group_arn
  sns_alert_topic_arn     = var.sns_alert_topic_arn
}

# 11. GitHub Actions OIDC Deploy Role
module "iam_oidc" {
  source = "../../modules/iam_oidc"

  project_name = var.project_name
  github_repo  = var.github_repo
}
