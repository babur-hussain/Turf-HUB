# TurfHub Production Observability, Alert Rules & Dashboards

This document defines the metrics, alarm thresholds, severity classifications, and notification channels for monitoring TurfHub infrastructure and business operations on AWS.

---

## 1. Alert Rules Matrix

| Alarm Name | Metric / Query | Threshold | Evaluation Window | Severity | Notification Action |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`turfhub-api-5xx-spike`** | `HTTPCode_Target_5XX_Count` | `> 1%` of total requests | 5 minutes (2 periods) | **SEV-1 (Critical)** | PagerDuty / On-Call SMS + Slack `#alerts-critical` |
| **`turfhub-api-p95-latency`** | `TargetResponseTime` (p95) | `> 800 ms` | 5 minutes (2 periods) | **SEV-2 (High)** | Slack `#alerts-high` |
| **`turfhub-alb-unhealthy-hosts`** | `UnHealthyHostCount` (`/health/ready`) | `> 0` hosts unhealthy | 1 minute (2 periods) | **SEV-1 (Critical)** | PagerDuty / On-Call |
| **`turfhub-bullmq-backlog`** | `turfhub_queue_depth` | `> 100` pending jobs | 10 minutes (3 periods) | **SEV-2 (High)** | Slack `#alerts-high` |
| **`turfhub-dlq-growth`** | `turfhub_failed_jobs_total` | `> 5` in 15 minutes | 15 minutes (1 period) | **SEV-2 (High)** | Slack `#alerts-high` |
| **`turfhub-webhook-lag`** | `webhook_events` unhandled age | `> 5 minutes` | 5 minutes | **SEV-1 (Critical)** | PagerDuty / Slack `#alerts-critical` |
| **`turfhub-circuit-breaker-tripped`** | `turfhub_circuit_breaker_state` | `> 0` (OPEN / HALF_OPEN) | 1 minute | **SEV-2 (High)** | Slack `#alerts-high` |
| **`turfhub-redis-memory-high`** | `DatabaseMemoryUsagePercentage` | `> 70%` | 5 minutes | **SEV-2 (High)** | Slack `#alerts-high` |
| **`turfhub-ec2-cpu-high`** | `CPUUtilization` | `> 80%` | 10 minutes | **SEV-3 (Warning)** | Auto Scaling Trigger + Slack `#alerts-infra` |
| **`turfhub-invariant-violations`** | `turfhub_invariants_violations_total`| `> 0` | Immediate | **SEV-1 (Critical)** | PagerDuty + Slack `#alerts-critical` |

---

## 2. CloudWatch Dashboard Architecture (`turfhub-production-overview`)

The production CloudWatch dashboard is structured into 4 logical panes:

```mermaid
flowchart TD
    subgraph Overview["CloudWatch Dashboard: turfhub-production-overview"]
        Pane1["1. Traffic & Latency<br/>• Request Count by Route<br/>• P50, P90, P95 Latency<br/>• HTTP 2xx, 4xx, 5xx Rate"]
        Pane2["2. Business Funnel<br/>• Holds Created / Second<br/>• Booking Conversions vs Expirations<br/>• Payment Captures & Route Transfers"]
        Pane3["3. Resilience & Queues<br/>• BullMQ Active / Waiting Jobs<br/>• Notification Delivery Latency<br/>• Mongo Transaction Retries<br/>• Circuit Breaker States"]
        Pane4["4. Infrastructure Health<br/>• ASG In-Service Instances<br/>• Redis CPU & Memory Utilization<br/>• ALB Active SSE Connections"]
    end
```

---

## 3. Incident Severity Escalation Matrix

- **SEV-1 (Critical Outage)**: Player unable to complete checkout, webhook ingestion paused, database split-brain, double-booking reported.
  - *Response Time*: Immediate (< 15 minutes).
  - *Channel*: Automatic PagerDuty phone alert + P1 Slack channel.
- **SEV-2 (Degraded Functionality)**: Secondary provider outage (e.g. WhatsApp fallback to SMS, latency degraded, reports generation delayed).
  - *Response Time*: < 1 hour during business hours.
  - *Channel*: Slack `#alerts-high`.
- **SEV-3 (Warning / Warning Metric)**: CPU utilization > 70%, disk space > 75%, non-critical retry spikes.
  - *Response Time*: Next business day.
  - *Channel*: Slack `#alerts-infra`.
