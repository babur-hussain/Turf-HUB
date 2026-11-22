# Payments Module

## Purpose & Scope

Handles payment gateway integration:

- Razorpay order creation with integer paise amounts.
- Webhook signature validation (`X-Razorpay-Signature`).
- Idempotent processing of payment events (`payment.captured`, `payment.failed`, `refund.processed`).
- Never mutates payment or booking state based on client redirects.
