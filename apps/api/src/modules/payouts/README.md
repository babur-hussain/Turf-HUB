# Payouts Module

## Purpose & Scope

Coordinates turf owner settlements and split transfers via Razorpay Route:

- Calculates platform commission fee in integer paise (`calcPlatformFee(amountPaise, commissionBps)`).
- Triggers automatic split transfers to turf owners' linked bank accounts.
- Tracks payout reconciliation and ledger records.
