# TurfHub On-Call & Incident Management Guide

Operational guide for engineers on-call for TurfHub production systems.

---

## 1. Incident Severity Levels

| Severity | Definition | Target Response (MTTA) | Target Resolution (MTTR) | Example Scenarios |
|---|---|---|---|---|
| **P1 - Critical** | Catastrophic outage affecting booking revenue or data integrity | **< 15 minutes** | **< 1 hour** | - Zero bookings can be placed.<br>- Database primary down / corrupt.<br>- Payment webhook failure affecting all checkouts. |
| **P2 - Major** | Core feature degraded with viable workaround | **< 30 minutes** | **< 4 hours** | - WhatsApp notifications delayed.<br>- Owner analytics dashboard timing out.<br>- Search latency p95 > 2 seconds. |
| **P3 - Minor** | Minor issue / cosmetic bug / single non-critical tenant affected | **< 2 hours** | **< 24 hours** | - Push notification delivery failure for single user.<br>- Minor UI formatting discrepancy. |

---

## 2. First 15 Minutes Checklist (P1 Triage)

1. **Acknowledge the Alert**:
   - Acknowledge PagerDuty / OpsGenie alert within 5 minutes to prevent secondary escalation.
2. **Establish the Incident Channel**:
   - Open `#incident-yyyy-mm-dd-<shortname>` in Slack/Discord.
   - Post initial status: `[INVESTIGATING] Investigating alert: <ALERT_NAME>`.
3. **Assess Scope & Blast Radius**:
   - Check public health endpoint:
     ```bash
     curl -fsS https://api.turfhub.in/health/deep
     ```
   - Check CloudWatch Dashboard: Is error rate elevated across all endpoints or specific to checkout?
4. **Halt Harmful In-flight Automation**:
   - If bad code was deployed within the last 30 minutes, **rollback immediately** before debugging root cause.
5. **Update External Status**:
   - Post on status page: *"We are currently investigating issues affecting venue bookings. Updates will follow within 15 minutes."*

---

## 3. Escalation Paths

| Role | Responsibility | Contact Method |
|---|---|---|
| **Primary On-Call** | Initial triage, diagnosis, and mitigation | PagerDuty Rotation |
| **Secondary On-Call** | Support lead, log analysis, communications | PagerDuty Backup |
| **Database Lead** | MongoDB Atlas failover, index fixes, transaction recovery | Direct Mobile / Slack |
| **Engineering Lead** | Rollback approvals, vendor escalations (Razorpay/Meta) | Direct Mobile / Slack |

---

## 4. Communication Templates

### Player Broadcast (Checkout Degraded)
> *"We are currently experiencing a temporary issue with payment processing for turf bookings. If your money was deducted but your booking is not showing as confirmed, rest assured our automatic reconciliation system will confirm your slot or issue an automatic 100% refund within 1 hour."*

### Owner Broadcast (Platform Degradation)
> *"Notice to Turf Owners: Our engineering team is currently addressing a technical issue affecting online booking sync. Your walk-in booking and check-in tools remain operational. Offline slots are safe from double-booking."*

### Post-Mortem Incident Template
- **Summary**: What happened, start time, end time, total customer impact.
- **Root Cause**: 5 Whys analysis of why the failure occurred.
- **Mitigation & Timeline**: Chronological log of triage steps taken.
- **Action Items**: Preventative measures, new invariant checks, or alarm adjustments added to backlog.
