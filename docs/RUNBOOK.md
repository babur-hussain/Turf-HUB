# TurfHub Production Operations Runbook

Comprehensive operational runbook for deploying, scaling, rotating secrets, and managing incidents on the TurfHub platform.

---

## 1. Deployment & Rolling Updates

### Standard Release Procedure

1. Create release branch or Git tag on `main`:
   ```bash
   git tag v1.2.0
   git push origin v1.2.0
   ```
2. GitHub Actions runs CI, builds the immutable container image, tags with Git commit SHA, and pushes to ECR.
3. Database migrations run automatically before instances are refreshed:
   ```bash
   pnpm db:migrate
   ```
4. ASG triggers an instance refresh with `MinHealthyPercentage: 75%` and `InstanceWarmup: 90s`.
5. Target group verifies new instances via `/health/ready` before deregistering old instances.

### Zero-Downtime Rollback Procedure

If a new release causes errors or performance regression:

1. Identify the previous stable image digest in ECR:
   ```bash
   aws ecr describe-images --repository-name turfhub-api-production --query 'imageDetails[?imageTags!=`null`]'
   ```
2. Trigger immediate ASG rollback:
   ```bash
   aws autoscaling rollback-instance-refresh --auto-scaling-group-name turfhub-prod-api-asg
   ```
3. Or redeploy previous stable Git tag via GitHub Actions `deploy-production.yml` with workflow dispatch input `image_tag: <PREVIOUS_COMMIT_SHA>`.

---

## 2. Horizontal & Vertical Scaling Runbook

### Automatic Scaling

- **API ASG**:
  - Scale out when ALB Target Response Time p95 > 800ms or CPU > 70% for 3 minutes.
  - Scale in when CPU < 30% for 15 minutes.
- **Worker ASG**:
  - Scale out when BullMQ waiting jobs in `notifications` or `bookings` queue > 500.

### Emergency Manual Scaling

To handle sudden viral traffic spikes (e.g. major local tournament registration):

```bash
aws autoscaling set-desired-capacity \
  --auto-scaling-group-name turfhub-prod-api-asg \
  --desired-capacity 6 \
  --honor-cooldown
```

---

## 3. Secret Rotation Procedures

### A. Firebase Admin Service Account Key Rotation

1. In Firebase Console -> **Project Settings** -> **Service accounts**.
2. Click **Generate new private key** (downloads JSON file).
3. Update secret in AWS Secrets Manager:
   ```bash
   aws secretsmanager update-secret \
     --secret-id turfhub/production/firebase \
     --secret-string file://new-firebase-creds.json
   ```
4. Restart application containers to load new key:
   ```bash
   aws autoscaling start-instance-refresh --auto-scaling-group-name turfhub-prod-api-asg
   ```
5. Verify authentication by calling `/api/v1/auth/me`.
6. Delete the old private key in Firebase Console.

### B. Razorpay Key & Webhook Secret Rotation

1. In Razorpay Dashboard -> **Settings** -> **API Keys** -> Click **Regenerate Key**.
2. Razorpay provides an option: _"Deactivate existing key in 24 hours"_ — **always select this** to avoid downtime during propagation.
3. Update AWS Secrets Manager secret `turfhub/production/razorpay` with `key_id` and `key_secret`.
4. Update webhook secret in Razorpay Dashboard under **Webhooks**.
5. Trigger instance refresh on API and Worker ASGs.
6. Trigger a mock payment or test webhook to verify 200 OK signature validation.

### C. Meta WhatsApp System User Access Token Rotation

1. In Meta Business Manager -> **System Users** -> Select TurfHub System User.
2. Click **Generate Token** (select `whatsapp_business_messaging` and `whatsapp_business_management` permissions).
3. Update AWS Secrets Manager `turfhub/production/meta-whatsapp`.
4. Restart Worker ASG containers.
5. Send a test booking confirmation notification to verify delivery.

### D. Check-in Secret Dual-Key Rotation

To rotate `CHECKIN_SECRET` without invalidating already-issued QR codes:

1. Update `CHECKIN_SECRET` to support comma-separated keys: `NEW_SECRET_32_CHARS,OLD_SECRET_32_CHARS`.
2. QR generator issues tokens using `NEW_SECRET`.
3. QR validator accepts tokens matching either `NEW_SECRET` or `OLD_SECRET`.
4. After 24 hours (all active bookings checked in or completed), remove `OLD_SECRET`.

---

## 4. Incident Response Runbooks

### Runbook 1: High 5XX Error Rate Spike

1. Inspect CloudWatch Dashboard and recent logs:
   ```bash
   aws logs tail /turfhub/production/api --follow --filter-pattern "ERROR"
   ```
2. Check MongoDB replica set status via `/health/deep`.
3. Check Redis connection and memory usage.
4. If a bad release is identified, trigger rollback immediately.

### Runbook 2: MongoDB Connection Pool Exhaustion

**Symptoms**: Requests timing out with `MongoServerSelectionError` or `connection pool exhausted`.

1. Check active connections in Atlas Metrics.
2. If runaway queries are locking the primary, identify slow operations:
   ```javascript
   db.currentOp({ active: true, secs_running: { $gt: 5 } });
   ```
3. Kill runaway unindexed queries:
   ```javascript
   db.killOp(<opId>);
   ```
4. Verify secondary read preferences are functioning for `/public/venues`.

### Runbook 3: Payment Webhook Backlog

**Symptoms**: Players report payments debited but bookings remaining in `PENDING_PAYMENT`.

1. Check webhook processing queue in BullMQ / CloudWatch.
2. Verify signature secret in AWS Secrets Manager matches Razorpay Dashboard.
3. Run payment reconciliation job manually to immediately confirm backed bookings:
   ```bash
   pnpm invariants:check
   ```

---

## 5. Admin Console Incident Operations

For operational runbooks executed via the Admin Console (`admin.turfhub.in`), consult [ADMIN_GUIDE.md](file:///Users/baburhussain/Documents/Sports Management Software/docs/ADMIN_GUIDE.md):

- **Dropped Webhook Replay (`#webhook-replay`)**: Re-synchronize gateway status via `/admin/payments` -> **Re-sync**.
- **Payout Transfer Retry (`#transfer-retry`)**: Validate corrected bank account IFSC in KYC viewer `/admin/tenants/[id]` and retry via `/admin/transfers` -> **Retry Transfer**.
- **Emergency Slot Unlock & Force Refund (`#slot-unlock`)**: Cancel slot lock, issue refund, and unlock turf inventory with Maker-Checker dual authorization via `/admin/bookings/[id]` and `/admin/approvals`.
- **PII Reveal Quota Exceeded (`#pii-quota-exceeded`)**: Hourly quota resets automatically every hour; super-admin emergency override instructions.

---

## 6. Clubhouse TV & Live Stream Operations (S4)

- **Re-pairing a Clubhouse TV Screen**: If a display loses `localStorage` or shows a fresh 6-char code on `/tv`, revoke the stale device in `/owner/displays` (`DELETE /v1/owner/tv/displays/:id`) and pair the new 6-char code cleanly.
- **Compromised Display Token**: Click **Revoke** in `/owner/displays`; `DeviceAuthGuard` rejects further bootstrap/stream calls immediately (`401`), returning the screen to the unpaired pairing view.
- **Stalled Live Stream on TV**: `TvPairedRuntime` triggers a bootstrap resync automatically after 60s of SSE silence; staff can verify connectivity by toggling theme (`Light`/`Dark`/`High Contrast`) in `/owner/displays` and observing instant SSE reload.
- **OBS Overlay Showing Solid Background**: Verify the OBS Browser Source runs without forced opaque custom CSS and targets `/overlay/<token>` (where `data-obs-overlay="true"` keeps `html` and `body` transparent).
