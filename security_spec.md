# Koza 5.0 Security Specification (Payload-First TDD)

## 1. Data Invariants
1. Every document under `/users/{userId}` belongs exclusively to `userId` (`ownerId == request.auth.uid`) with verified email (`request.auth.token.email_verified == true`).
2. PII (`email`) is strictly isolated in `/users/{userId}/private/{docId}` and never stored on the root profile or task collections.
3. Every `TaskClaimDoc` under `/users/{userId}/tasks/{taskId}/claims/{claimId}` requires an existing parent task owned by `userId` and matching `taskId`.
4. All document IDs (`userId`, `taskId`, `claimId`, `ruleId`, `runId`, `snapshotId`, `docId`) match `^[a-zA-Z0-9_\-]+$` and are at most 128 characters.
5. `ownerId` and `createdAt` are immutable on update; `createdAt` on create and `updatedAt` on update must equal `request.time`.
6. Every string has an explicit `.size()` cap aligned with `firebase-blueprint.json`, and `agentPipeline` array is capped at 9 validated agent entries.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Cross-user read/write**: User B reads `/users/userA/tasks/t1` → `PERMISSION_DENIED`.
2. **Unverified email write**: `email_verified: false` creating `/users/userA/tasks/t1` → `PERMISSION_DENIED`.
3. **Owner spoofing**: User A writes `ownerId: "userB"` inside `/users/userA/tasks/t1` → `PERMISSION_DENIED`.
4. **Ghost/shadow field**: User A adds `isAdmin: true` to `/users/userA/tasks/t1` → `PERMISSION_DENIED`.
5. **Poisoned ID**: Document ID containing spaces, slashes, or 200+ characters → `PERMISSION_DENIED`.
6. **Oversized topic/summary**: `topic` > 180 chars or `synthesizedSummary` > 4000 chars → `PERMISSION_DENIED`.
7. **Orphan claim**: Creating `/users/userA/tasks/nonexistent/claims/c1` → `PERMISSION_DENIED`.
8. **TaskId mismatch**: Claim payload `taskId: "other"` inside `/tasks/t1/claims/c1` → `PERMISSION_DENIED`.
9. **Client timestamp forgery**: Sending `createdAt: "2020-01-01"` instead of `request.time` → `PERMISSION_DENIED`.
10. **Immutable field tampering**: Updating `ownerId` or `createdAt` on an existing task → `PERMISSION_DENIED`.
11. **Unbounded array injection**: Sending 20 entries in `automation_rules.agentPipeline` → `PERMISSION_DENIED`.
12. **Blanket list query**: Listing `/users/userA/tasks` as User B without ownership match → `PERMISSION_DENIED`.
