# TurfHub AWS Infrastructure Deployment Guide

This directory contains the modular Terraform Infrastructure as Code (IaC) for deploying TurfHub on AWS (`ap-south-1` Mumbai).

---

## Architecture Overview

```
                            [Internet]
                                |
                   [AWS Route 53 (turfhub.in)]
                                |
                    [AWS WAFv2 (Web ACL)]
                                |
             [AWS Application Load Balancer (Public)]
                 /                           \
        HTTPS:443 / Target Group:4000         HTTPS:443 (Assets)
               /                               \
     [EC2 Auto Scaling Group]         [Amazon CloudFront + S3]
   - turfhub-api (Multi-AZ)
   - turfhub-worker (Background)
           |             \
           |              \ (Egress via NAT Gateways)
           v               v
 [ElastiCache Redis]  [MongoDB Atlas (M10+)]
```

---

## Directory Structure

- `bootstrap/`: Provisions remote state S3 bucket and DynamoDB lock table.
- `modules/`: Reusable Terraform building blocks:
  - `vpc`: 2 AZs, public, private app, and private data subnets with NAT Gateways.
  - `security_groups`: Least-privilege ingress and egress firewalls.
  - `s3_storage`: KYC (private KMS), Public Assets (CloudFront OAC), and Exports (7-day lifecycle).
  - `elasticache`: Multi-AZ Redis replication group with `noeviction` policy.
  - `alb`: Application Load Balancer with 3600s SSE idle timeout and `/health/ready` target group.
  - `waf`: AWS WAFv2 with CommonRuleSet, BadInputs, and rate limiting.
  - `compute_asg`: Launch templates with IMDSv2 and SSM, and rolling Auto Scaling Groups.
  - `secrets`: AWS Secrets Manager placeholders.
  - `dns_ses`: Route 53 alias records, SES Easy DKIM, custom MAIL FROM, and DMARC.
  - `cloudwatch`: Log groups, P1/P2 metric alarms, and operations dashboard.
  - `iam_oidc`: GitHub Actions OIDC roles for automated CI/CD deployments.
- `environments/`:
  - `staging/`: Cost-optimized single-NAT configuration for pre-production.
  - `production/`: Fully redundant Multi-AZ production topology.

---

## Ordered Deployment Procedure

### Phase 1: Bootstrap State Storage
Run once per AWS account:
```bash
cd infra/bootstrap
terraform init
terraform apply
```

### Phase 2: Deploy Staging
1. Create `infra/environments/staging/terraform.tfvars`:
   ```bash
   cp infra/environments/staging/terraform.tfvars.example infra/environments/staging/terraform.tfvars
   ```
2. Initialize and apply:
   ```bash
   cd infra/environments/staging
   terraform init
   terraform plan -out=staging.tfplan
   terraform apply staging.tfplan
   ```
3. Copy the output `nat_gateway_eips` and add them to MongoDB Atlas Network Access.
4. Populate secrets in AWS Secrets Manager:
   - `turfhub/staging/mongodb-uri`
   - `turfhub/staging/razorpay`
   - `turfhub/staging/meta-whatsapp`
   - `turfhub/staging/firebase`
   - `turfhub/staging/checkin-secret`

### Phase 3: Deploy Production
1. Create `infra/environments/production/terraform.tfvars`:
   ```bash
   cp infra/environments/production/terraform.tfvars.example infra/environments/production/terraform.tfvars
   ```
2. Initialize and review plan:
   ```bash
   cd infra/environments/production
   terraform init
   terraform plan -out=prod.tfplan
   terraform apply prod.tfplan
   ```
3. Add production NAT Gateway EIPs to MongoDB Atlas IP whitelist.
4. Inject production secrets into AWS Secrets Manager.
5. Verify SES domain verification status and Route 53 DNS records.
