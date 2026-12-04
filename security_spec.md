# Firestore Security Specification (Phase 0: Payload-First Security TDD)

## 1. Data Invariants
1. **Identity Isolation**: Every user-owned document (`tests`, `wrongNotes`, `studyLogs`, `aiInsights`, `users/{userId}/...`) must strictly bind `ownerId == request.auth.uid` on create and keep `ownerId` immutable on update.
2. **PII Isolation**: User email is stored exclusively in `/users/{userId}/private/info` and is never readable or listable by any other user.
3. **Temporal Integrity**: `createdAt` must equal `request.time` on create and remain immutable on update; `updatedAt` must equal `request.time` on create and update.
4. **Path Variable & Payload Size Hardening**: All document IDs match `^[a-zA-Z0-9_\-]+$` (1..128 chars). All strings and arrays have explicit upper bounds.
5. **Relational Share Integrity**: Creating a `/sharedTests/{shareId}` or `/communityPosts/{postId}` snapshot requires verifying `exists()` and `get()` on `/tests/$(incoming().sourceTestId)` to prove the caller owns the source test. Listing `/sharedTests` is strictly forbidden (`allow list: if false`). Listing `/communityPosts` strictly enforces `resource.data.visibility == 'public'` with zero `get()` calls and zero PII (never storing email).
6. **Zero-Trust List Queries**: All user-owned `allow list` rules explicitly evaluate `resource.data.ownerId == request.auth.uid`, and `/communityPosts` explicitly evaluates `resource.data.visibility == 'public'` (or verified primary admin email), with zero `get()`/`exists()` lookups inside list blocks.
7. **Verified Admin RBAC & Maintenance Controls**: Only verified primary admin (`request.auth.token.email == '2004ttgg@gmail.com' && request.auth.token.email_verified == true`) or `/admins/{uid}` members can update `/systemSettings/maintenance` or moderate/hide/delete other users' `/communityPosts`. Non-admins cannot escalate into `/admins`.
8. **Maintenance Lock Enforcement**: When `/systemSettings/maintenance` sets `globalMaintenance == true` or `disableCommunity == true`, non-admin writes to `/communityPosts`, `/qnaQuestions`, and `/qnaAnswers` are blocked at the database layer.
9. **Q&A Relational Integrity & Anti-Spoofing**: Creating a `/qnaAnswers/{answerId}` document requires verifying `exists()` and `get()` on `/qnaQuestions/$(incoming().questionId)` (which must be `'public'` unless caller is an admin). Regular users can never set `isAdminReply: true` on create or update.
10. **Q&A Resolved Terminal Lock**: Once a `/qnaQuestions/{questionId}` reaches `status == 'resolved'`, non-admin owners can no longer mutate it (admins retain override to moderate or reopen).
11. **Non-PII Competitive Leaderboard (`/learnerProfiles`)**: User emails stay isolated in `/userAccounts` and `/users/{userId}/private`. Public leaderboard rankings read strictly from `/learnerProfiles/{userId}` with bounded per-write XP (`+250`) and SP (`+200`) increments.
12. **Admin-Only Events (`/events`)**: Only verified admins can create, update, pin, hide, or delete events; non-admins can only read `visibility == 'public'` events.
13. **Action-Based & Terminal-Locked Friend Battles (`/battles`)**: Battle updates validate state transitions (`waiting` → `in_progress` join, per-player single-submit score updates, and terminal lock once `status == 'completed'` so scores/`winnerId` cannot be rewritten and rewards can only be claimed once per participant).

## 2. The "Dirty Dozen" Attack Payloads (All MUST Return PERMISSION_DENIED)
1. **Identity Spoofing on Test Create**: `{ ownerId: "victim_uid", ... }` signed in as `attacker_uid`.
2. **Shadow Ghost Field Injection**: Valid `BlankTest` or `CommunityPost` payload plus `isAdmin: true` or `shadowField: "x"`.
3. **Owner Mutation on Update**: Updating `tests/{testId}` or `communityPosts/{postId}` with `{ ownerId: "other_uid" }`.
4. **Client Timestamp Forgery**: Creating a test or community post with `createdAt` set to a past client timestamp instead of `request.time`.
5. **Path ID Poisoning**: Creating `/tests/../../invalid*id` or a 500-character document ID.
6. **Oversized Title / Description Denial-of-Wallet**: Creating a `BlankTest` with `title` length > 120 chars or `CommunityPost` with `description` > 300 chars.
7. **Unbounded Array Attack**: Creating a `BlankTest` or `CommunityPost` with `items` length = 0 or > 80, or `items[0]` not a map.
8. **Orphaned Community / Shared Test Creation**: Creating `/communityPosts/{postId}` or `/sharedTests/{shareId}` pointing to a non-existent or victim-owned `sourceTestId`.
9. **Blanket List Scraping**: Listing `/tests` or `/wrongNotes` without filtering `ownerId == request.auth.uid`, listing `/communityPosts`, `/qnaQuestions`, or `/qnaAnswers` without `visibility == 'public'`, or listing `/sharedTests` at all.
10. **PII Cross-Read**: Signed-in user A reading `/users/userB/private/info`.
11. **Non-Owner Community Post Modification/Delete**: User B attempting to update or delete User A's `/communityPosts/{postId}`.
12. **Unverified Email Write**: Attempting any write when `request.auth.token.email_verified == false`.
13. **Non-Admin Maintenance Tampering**: Regular user attempting to toggle `/systemSettings/maintenance` flags.
14. **Admin Self-Escalation**: Regular user attempting to create `/admins/{theirUid}`.
15. **Spoofed Unverified Admin Email**: Actor claiming admin email with `email_verified: false` reading hidden community posts or writing `/systemSettings/maintenance`.
16. **Hidden Community Post Read**: Non-admin attempting `get` on a `visibility: 'hidden'` community post.
17. **Admin Reply Badge Spoofing**: Non-admin user creating or updating `/qnaAnswers/{answerId}` with `isAdminReply: true`.
18. **Orphaned Q&A Answer Creation**: Creating `/qnaAnswers/{answerId}` referencing a non-existent or `hidden` `questionId`.
19. **Resolved Q&A Mutation Bypass**: Non-admin owner attempting to update `/qnaQuestions/{questionId}` after `status` is `'resolved'`.
20. **Community Maintenance Bypass on Q&A**: Non-admin creating `/qnaQuestions` or `/qnaAnswers` while `disableCommunity == true` or `globalMaintenance == true`.
