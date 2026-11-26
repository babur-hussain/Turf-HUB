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
    key            = "staging/terraform.tfstate"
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
      Environment = "staging"
      ManagedBy   = "Terraform"
    }
  }
}

# 1. VPC & Networking
module "vpc" {
  source = "../../modules/vpc"

  project_name       = var.project_name
  environment        = "staging"
  vpc_cidr           = "10.10.0.0/16"
  single_nat_gateway = true # Cost savings for staging
}

# 2. Security Groups
module "security_groups" {
  source = "../../modules/security_groups"

  project_name = var.project_name
  environment  = "staging"
  vpc_id       = module.vpc.vpc_id
}

# 3. S3 Storage & Assets CloudFront
module "s3_storage" {
  source = "../../modules/s3_storage"

  project_name = var.project_name
  environment  = "staging"
  aws_region   = var.aws_region
}

# 4. ElastiCache Redis
module "elasticache" {
  source = "../../modules/elasticache"

  project_name       = var.project_name
  environment        = "staging"
  node_type          = "cache.t4g.micro"
  num_cache_clusters = 1 # Single node for staging
  subnet_ids         = module.vpc.private_data_subnet_ids
  security_group_ids = [module.security_groups.redis_security_group_id]
}

# 5. Application Load Balancer
module "alb" {
  source = "../../modules/alb"

  project_name       = var.project_name
  environment        = "staging"
  vpc_id             = module.vpc.vpc_id
  public_subnet_ids  = module.vpc.public_subnet_ids
  security_group_ids = [module.security_groups.alb_security_group_id]
  certificate_arn    = var.certificate_arn
}

# 6. WAF (Count Mode for Staging)
module "waf" {
  source = "../../modules/waf"

  project_name = var.project_name
  environment  = "staging"
  alb_arn      = module.alb.alb_arn
  action_mode  = "count" # Monitor without blocking
}

# 7. Compute Auto Scaling Groups
module "compute_asg" {
  source = "../../modules/compute_asg"

  project_name            = var.project_name
  environment             = "staging"
  instance_type           = "t4g.small"
  subnet_ids              = module.vpc.private_app_subnet_ids
  security_group_ids      = [module.security_groups.app_asg_security_group_id]
  target_group_arn        = module.alb.target_group_arn
  api_min_size            = 1
  api_max_size            = 2
  api_desired_capacity    = 1
  worker_min_size         = 1
  worker_max_size         = 1
  worker_desired_capacity = 1
}

# 8. Secrets Manager Placeholders
module "secrets" {
  source = "../../modules/secrets"

  project_name = var.project_name
  environment  = "staging"
}

# 9. CloudWatch Alarms & Dashboards
module "cloudwatch" {
  source = "../../modules/cloudwatch"

  project_name            = var.project_name
  environment             = "staging"
  retention_in_days       = 30
  alb_arn_suffix          = module.alb.alb_arn
  target_group_arn_suffix = module.alb.target_group_arn
}
