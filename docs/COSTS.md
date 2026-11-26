# AWS Infrastructure Cost Estimation (ap-south-1 Mumbai)

Monthly infrastructure cost estimates for TurfHub across Staging and Production environments in AWS Region `ap-south-1` (Mumbai). All pricing is based on AWS On-Demand rates (further 30-50% savings available via 1-year Compute Savings Plans).

---

## 1. Staging Environment Estimate (~$85 - $115 / month)

| Service | Resource / Sizing | Monthly Cost (USD) | Notes |
|---|---|---|---|
| **Compute (EC2)** | 1x `t4g.small` (2 vCPU, 2GB RAM ARM64) | ~$13.50 | API + Worker combined (`PROCESS_TYPE=all`) |
| **ALB** | 1x Application Load Balancer | ~$18.00 | ~1 LCU usage |
| **NAT Gateway** | 1x NAT Gateway (Single AZ) | ~$32.40 | Plus data processing (~$5) |
| **ElastiCache** | 1x `cache.t4g.micro` (Single Node) | ~$9.50 | 500MB memory |
| **S3 Storage** | KYC, Assets, Exports (< 20 GB) | ~$1.00 | Infrequent access & standard |
| **CloudWatch** | Logs (30-day retention), Alarms, Metrics | ~$5.00 | Basic monitoring |
| **MongoDB Atlas** | M10 Cluster (2GB RAM, 10GB Storage) | ~$30.00 | Developer staging |
| **Total Staging** | | **~$110 / month** | |

---

## 2. Production Environment Estimate (~$380 - $550 / month)

| Service | Resource / Sizing | Monthly Cost (USD) | Notes |
|---|---|---|---|
| **API Compute (ASG)** | 2x `t4g.medium` (2 vCPU, 4GB RAM) Multi-AZ | ~$54.00 | Handles up to 1,500 req/s |
| **Worker Compute (ASG)**| 1x `t4g.small` (2 vCPU, 2GB RAM) | ~$13.50 | Background jobs & notifications |
| **ALB** | 1x Application Load Balancer | ~$25.00 | 2-3 LCUs peak |
| **AWS WAFv2** | 1 Web ACL + 4 Rules | ~$9.00 | Plus $0.60 per 1M requests |
| **NAT Gateways** | 2x NAT Gateways (Multi-AZ redundancy) | ~$64.80 | High availability egress |
| **ElastiCache Redis** | 2x `cache.t4g.small` (Multi-AZ replication) | ~$38.00 | 1.4GB RAM with automatic failover |
| **CloudFront & S3** | Static assets, KYC storage, Presigned URLs | ~$15.00 | Indian edge locations |
| **CloudWatch** | Logs (90-day retention), P1/P2 alarms, Dashboard | ~$15.00 | Full metrics |
| **Route 53 & SES** | Hosted zone, DNS queries, transactional emails | ~$5.00 | ~50k emails/month |
| **MongoDB Atlas** | M20 Dedicated Cluster (Multi-AZ + PITR) | ~$160.00 | 4GB RAM, continuous backup |
| **Total Production** | | **~$399 - $450 / month** | Baseline before reserved discounts |

---

## 3. Cost Optimization Levers

1. **AWS Savings Plans**:
   - Committing to a 1-year Compute Savings Plan reduces EC2 and Graviton hourly costs by **34%**.
2. **Atlas Annual Pre-Payment**:
   - Pre-committing to Atlas credits provides a **15-20%** discount.
3. **Single NAT Gateway in Staging**:
   - Staging uses a single NAT gateway (`single_nat_gateway = true`), saving ~$35/month.
4. **Lifecycle Expiration on S3**:
   - Export reports and temporary debug archives expire automatically in 7 days via S3 lifecycle rules.
