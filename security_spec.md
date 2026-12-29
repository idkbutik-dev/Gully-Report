# Dead Zone Security Specification (Phase 0)

## 1. Data Invariants
1. **No PII in Public Reports**: Documents in `/reports/{reportId}` never store email addresses, phone numbers, or private street addresses—only `reporterId` (UID), non-PII `reporterLabel`, coordinates, failure category, and public description.
2. **Identity Integrity**: Every report's `reporterId` must equal `request.auth.uid` on creation and remain immutable forever. Every confirmation's document ID `{userId}` and `userId` field must equal `request.auth.uid`.
3. **Verified Email Writes**: Creating reports, confirming reports, resolving owned reports, or loading sample data requires `request.auth != null && request.auth.token.email_verified == true`.
4. **Strict Public Visibility**: Every report must set `visibility == 'public'` and list queries must explicitly filter `visibility == 'public'`.
5. **Atomic Confirmations**: Confirming a report creates `/reports/{reportId}/confirmations/{uid}` and atomically increments parent `confirmedCount` by exactly `1` in the same batch (`existsAfter`).
6. **Terminal Status Locking**: Once a report reaches `status == 'resolved'`, no further updates are permitted (terminal state lock).
7. **Temporal Integrity**: `createdAt`, `updatedAt`, `confirmedAt`, and `seededAt` must equal server `request.time`.
8. **Size & Coordinate Bounds**: All strings enforce explicit `.size()` caps, IDs enforce `^[a-zA-Z0-9_\\-]+$` (max 128 chars), `lat` is in `[-90, 90]`, `lng` is in `[-180, 180]`, `timeOfDayHour` is in `[0, 23]`, `durationMins` is in `[0, 10080]`.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Identity Spoofing**: Create report with `reporterId: "someone_else"`.
2. **Shadow Field Injection**: Create report with extra ghost field `isVerified: true`.
3. **Unverified Email Write**: Create report when `request.auth.token.email_verified == false`.
4. **Invalid Category Poisoning**: Create report with `category: "nuclear"`.
5. **Coordinate Out-of-Range**: Create report with `lat: 120.5, lng: -200`.
6. **Inflated Initial Count**: Create report with `confirmedCount: 99`.
7. **Client Timestamp Forgery**: Create report with hardcoded `createdAt` not matching `request.time`.
8. **ID Poisoning**: Write to `/reports/` with a 200-character or punctuation-filled document ID.
9. **Unauthorized Owner Update**: Non-owner attempts to update another user's report `description` or `status`.
10. **Terminal State Bypass**: Owner attempts to reopen or modify a report after `status == 'resolved'`.
11. **Non-Atomic Confirmation Bump**: User increments `confirmedCount` on `/reports/{id}` without creating their `/confirmations/{uid}` doc in the same batch.
12. **Duplicate / Spoofed Confirmation**: User writes to `/reports/{id}/confirmations/other_user_id`.
