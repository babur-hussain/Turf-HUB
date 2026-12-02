# TurfHub Privacy & DPDP Compliance (`docs/PRIVACY.md`)

TurfHub aligns data collection, consent, portability, and erasure controls with India's **Digital Personal Data Protection (DPDP) Act 2023**.

---

## 1. Core Principles

1. **Data Minimization**: Collect only essential booking/auth identifiers. Scorers NEVER input guest player phone numbers or emails when logging matches.
2. **Purpose Limitation & Public Scrubbing**: Public venue pages, shareable scorecards (`docs/SCORING_PRIVACY.md`), and live streams omit `phone`, `email`, `userId`, `bookingId`, `bookingCode`, and `tenantId`.
3. **Explicit Channel Consent**:
   - Promotional alerts & WhatsApp notifications respect per-user `NotificationPreference` (`POST /me/whatsapp-consent`).
   - Scoring alerts use push/inbox only (`S1`), never cold SMS or marketing WhatsApp.
4. **Child / Minor Safeguards**: Accounts or participants flagged `isMinor: true` have display names masked (`First L.`) on public links and are omitted from `/live` and venue discovery feeds.

---

## 2. User Rights & Self-Service Flows

| Right                               | Endpoint / Mechanism                                           | Behaviour                                                                                                                                                                                      |
| :---------------------------------- | :------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Access / Portability Export**     | `GET /me/export` (`UsersService.exportData`)                   | Returns user profile, booking history, linked/claimed matches, roles, and `participantStats`.                                                                                                  |
| **Match Unlinking / Anonymisation** | `POST /matches/:id/remove-me`                                  | Appends `PARTICIPANT_ANONYMISED` (`Player-XXXX`), clears `userId`, and preserves match integrity.                                                                                              |
| **Account Deletion (`DELETE /me`)** | `UsersService.deleteAccount` + `UserAnonymizationService`      | Blocks only if active future confirmed bookings exist; revokes sessions, soft-deletes immediately, and irreversibly scrubs PII & match names across all matches into `Player-XXXX` pseudonyms. |
| **Consent Withdrawal**              | `PATCH /me/notifications/preferences` & `/me/whatsapp-consent` | Immediately halts non-essential notifications and logs audit entry.                                                                                                                            |

---

## 3. Data Retention Schedule

- **Booking & Financial Ledgers**: Retained per statutory GST / accounting compliance windows (`DATA_MODEL.md`).
- **Scoring Event Logs (`match_events`)**: Never mutated or auto-expired in hot DB (`TTL = none`). Optionally archived after `SCORING_ARCHIVE_AFTER_MONTHS` (default `12`) as gzipped JSONL in private S3 (`SCORING_ARCHIVE_ENABLED=true`) with transparent on-demand rehydration.
- **Audit Logs & PII Reveal Logs**: Immutable security audit trail retained for incident forensics (`SECURITY.md`).

For scoring-specific visibility rules, minor masking, claim-code hashing, and archival flows, see [SCORING_PRIVACY.md](./SCORING_PRIVACY.md).
