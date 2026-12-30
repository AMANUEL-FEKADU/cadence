# Security Specification — Cadence Habit Tracker

## 1. Data Invariants
1. **Strict Ownership**: Every document under `/users/{userId}`, `/users/{userId}/habits/{habitId}`, and `/users/{userId}/months/{monthKey}` belongs exclusively to the authenticated user whose `request.auth.uid == userId` and `data.userId == request.auth.uid`.
2. **No PII Storage**: `UserSettings` intentionally omits `email`, `phone`, and `address` fields.
3. **Immutability**: `userId`, `id`, `monthKey`, `createdDate`, and `createdAt` cannot be modified after creation.
4. **Temporal Integrity**: `createdAt` and `updatedAt` must equal `request.time`.
5. **Bounded Payloads**: All strings enforce explicit `.size()` bounds; `customDays` is bounded to `<= 7`; `entries` map is bounded to `<= 1000`; `dailyNotes` map is bounded to `<= 31`.
6. **Verified Identity**: All writes require `request.auth.token.email_verified == true`.
7. **Default Deny**: Catch-all rule rejects all unmatched paths and operations.

## 2. Dirty Dozen Attack Payloads (Expected: `PERMISSION_DENIED`)
1. Unauthenticated read of `/users/alice/habits/h1`
2. Cross-user read: Bob reads `/users/alice/habits/h1`
3. Cross-user list: Bob lists `/users/alice/habits`
4. Identity spoofing on create: Alice creates habit with `userId: "bob"`
5. Shadow field injection on create: Alice adds `{ isAdmin: true }` to habit document
6. Shadow field injection on update: Alice updates `role` in `/users/alice`
7. Value poisoning on update: Alice sets `name` to a 500-char string
8. Path ID poisoning: Alice writes to `/users/alice/habits/` with 200-char invalid ID containing `$`
9. Immutable field overwrite: Alice updates `createdAt` or `userId` on existing habit
10. Forged timestamp: Alice creates a month log with client timestamp instead of `request.time`
11. Unverified email write: User with `email_verified: false` tries to create a habit
12. Unbounded array/map attack: Alice sets `customDays` to 100 items or `dailyNotes` to 50 keys

## 3. Master Relationship Map
- `/users/{userId}`: Self-contained owner settings doc (`userId == request.auth.uid`).
- `/users/{userId}/habits/{habitId}`: Child of `userId`, secured by path wildcard `request.auth.uid == userId` and `data.userId == request.auth.uid`.
- `/users/{userId}/months/{monthKey}`: Child of `userId`, monthly bucket keyed by `YYYY-MM`.
