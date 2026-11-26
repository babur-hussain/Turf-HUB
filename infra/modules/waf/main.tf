resource "aws_wafv2_web_acl" "main" {
  name        = "${var.project_name}-${var.environment}-waf"
  description = "TurfHub WAF Protecting Application Load Balancer"
  scope       = "REGIONAL"

  default_action {
    allow {}
  }

  # 1. AWS Managed Common Rule Set
  rule {
    name     = "AWSManagedRulesCommonRuleSet"
    priority = 10

    override_action {
      dynamic "count" {
        for_each = var.action_mode == "count" ? [1] : []
        content {}
      }
      dynamic "none" {
        for_each = var.action_mode == "block" ? [1] : []
        content {}
      }
    }

    statement {
      managed_rule_group_statement {
        name        = "AWSManagedRulesCommonRuleSet"
        vendor_name = "AWS"
      }
    }

    visibility_config {
      cloudwatch_metrics_enabled = true
      metric_name                = "AWSCommonRuleSetMetric"
      sampled_requests_enabled   = true
    }
  }

  # 2. AWS Managed Known Bad Inputs
  rule {
    name     = "AWSManagedRulesKnownBadInputsRuleSet"
    priority = 20

    override_action {
      dynamic "count" {
        for_each = var.action_mode == "count" ? [1] : []
        content {}
      }
      dynamic "none" {
        for_each = var.action_mode == "block" ? [1] : []
        content {}
      }
    }

    statement {
      managed_rule_group_statement {
        name        = "AWSManagedRulesKnownBadInputsRuleSet"
        vendor_name = "AWS"
      }
    }

    visibility_config {
      cloudwatch_metrics_enabled = true
      metric_name                = "AWSKnownBadInputsMetric"
      sampled_requests_enabled   = true
    }
  }

  # 3. Global Rate Limit (1000 requests per 5 minutes per IP)
  rule {
    name     = "GlobalRateLimitPerIP"
    priority = 30

    action {
      dynamic "count" {
        for_each = var.action_mode == "count" ? [1] : []
        content {}
      }
      dynamic "block" {
        for_each = var.action_mode == "block" ? [1] : []
        content {}
      }
    }

    statement {
      rate_based_statement {
        limit              = 1000
        aggregate_key_type = "IP"
      }
    }

    visibility_config {
      cloudwatch_metrics_enabled = true
      metric_name                = "GlobalRateLimitMetric"
      sampled_requests_enabled   = true
    }
  }

  # 4. Strict Rate Limit on Booking Endpoints (100 requests per 5 minutes per IP)
  rule {
    name     = "BookingEndpointsRateLimit"
    priority = 40

    action {
      dynamic "count" {
        for_each = var.action_mode == "count" ? [1] : []
        content {}
      }
      dynamic "block" {
        for_each = var.action_mode == "block" ? [1] : []
        content {}
      }
    }

    statement {
      rate_based_statement {
        limit              = 100
        aggregate_key_type = "IP"

        scope_down_statement {
          byte_match_statement {
            search_string         = "/api/v1/bookings/"
            field_to_match {
              uri_path {}
            }
            text_transformation {
              priority = 0
              type     = "LOWERCASE"
            }
            positional_constraint = "STARTS_WITH"
          }
        }
      }
    }

    visibility_config {
      cloudwatch_metrics_enabled = true
      metric_name                = "BookingEndpointsRateLimitMetric"
      sampled_requests_enabled   = true
    }
  }

  visibility_config {
    cloudwatch_metrics_enabled = true
    metric_name                = "${var.project_name}${var.environment}WAFMetric"
    sampled_requests_enabled   = true
  }

  tags = {
    Name        = "${var.project_name}-${var.environment}-waf"
    Project     = var.project_name
    Environment = var.environment
  }
}

# Association with Application Load Balancer
resource "aws_wafv2_web_acl_association" "alb_association" {
  resource_arn = var.alb_arn
  web_acl_arn  = aws_wafv2_web_acl.main.arn
}
