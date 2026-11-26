# MongoDB Atlas Architecture & Disaster Recovery Guide

This guide details the MongoDB Atlas architecture, networking security, and backup/restore procedures for TurfHub.

---

## 1. Cluster Tier Sizing

| Environment | Tier | RAM / Storage | Replica Set Topology | Backup Strategy |
|---|---|---|---|---|
| **Local / Dev** | Docker rs0 | Local | 1 Primary, 1 Secondary, 1 Arbiter | Ephemeral |
| **Staging** | Atlas M10 / M20 | 2GB - 4GB RAM | 3-node Replica Set (`ap-south-1`) | Daily Cloud Snapshots (7 days) |
| **Production** | Atlas M20 / M30 | 4GB - 8GB RAM | 3-node Dedicated across 3 AZs | Continuous PITR (Point-in-Time Recovery) |

> [!IMPORTANT]
> TurfHub requires MongoDB replica sets for multi-document ACID transactions (`withTransaction` / `withTransactionRetry`). Shared/Serverless tiers (M0/M2/M5) have transaction limitations and do not support VPC Peering or PrivateLink. Production **must** run on **M10 or higher**.

---

## 2. Network Access & Security

TurfHub instances run inside private subnets without public IPs. All outbound traffic routes through AWS NAT Gateways with static Elastic IPs.

### Step 1: Whitelist AWS NAT Gateway Elastic IPs
1. Obtain the NAT Gateway EIPs from Terraform output:
   ```bash
   cd infra/environments/production
   terraform output nat_gateway_eips
   ```
2. Navigate to **MongoDB Atlas Console** -> **Network Access** -> **IP Access List**.
3. Add each EIP with `/32` CIDR notation (e.g. `13.235.x.x/32`).
4. Add comment: `AWS-Production-NAT-Gateway-1` and `AWS-Production-NAT-Gateway-2`.

### Step 2: AWS PrivateLink (Enterprise / M10+)
For zero-internet data plane traffic:
1. Navigate to **Network Access** -> **Private Endpoints**.
2. Select **AWS** and region `ap-south-1`.
3. Provide the TurfHub VPC ID (`module.vpc.vpc_id`) and Subnet IDs.
4. Atlas creates an AWS VPC Endpoint Service that connects directly into the TurfHub private data subnets.

---

## 3. Database User & Roles (Least Privilege)

Create an application database user with minimum required privileges:
- **Username**: `turfhub_app_user`
- **Authentication**: SCRAM-SHA-256 or AWS IAM Role ARN Authentication.
- **Roles**:
  - `readWrite` on `turfhub` database.
  - No access to `admin`, `config`, or `local` databases.
  - Drop database / cluster admin privileges strictly denied.

---

## 4. Continuous Backup & Point-in-Time Recovery (PITR)

### Backup Configuration
- **Point-in-Time Recovery**: Enabled with 1-minute granularity and 7-day retention window.
- **Daily Snapshots**: Retained for 30 days.
- **Monthly Snapshots**: Retained for 12 months for financial ledger compliance.

---

## 5. Quarterly Disaster Recovery Restore Drill

Conduct this drill quarterly in staging:
1. Note a known financial ledger balance timestamp `T_TARGET`.
2. In Atlas Console, navigate to **Clusters** -> **Backup** -> **Restore**.
3. Select **Point in Time Restore** and set time to `T_TARGET`.
4. Restore to a new temporary cluster: `turfhub-staging-restore-drill`.
5. Run the invariant checker script against the restored cluster:
   ```bash
   MONGO_URI="mongodb+srv://<drill-user>:<pass>@turfhub-staging-restore-drill.mongodb.net/turfhub" pnpm invariants:check
   ```
6. **Pass Criteria**:
   - Invariant checker reports 6/6 PASS.
   - All bookings and double-entry ledger entries match the exact state at `T_TARGET`.
   - Restore duration completes within Recovery Time Objective (RTO < 2 hours).
7. Terminate the temporary drill cluster.
