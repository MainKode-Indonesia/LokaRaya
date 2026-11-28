# Security Specification & Hardened Rules Audit (LokaRaya)

## 1. Data Invariants
1. **Admin-Only Catalog Control**: Only verified admins (`isAdmin()`) may create, update, or delete documents in `/destinations/{destinationId}`. Non-admin users can only read `active` destinations.
2. **Referential Integrity on Reviews**: A review in `/reviews/{reviewId}` cannot be created unless the referenced `/destinations/{destinationId}` exists (`exists(...)`) and the authenticated user's email is verified.
3. **Identity & Ownership Integrity**: Every review's `authorId` must strictly match `request.auth.uid` on creation and remain immutable on update.
4. **No Shadow Fields or Resource Poisoning**: Every document write passes a standalone `isValid[Entity]()` helper enforcing `keys().hasAll(...)` and `keys().hasOnly(...)`, strict `.size()` limits on all strings and arrays, coordinate range bounds (`lat` in `[-90, 90]`, `lng` in `[-180, 180]`), and `isValidId()` regex checks on document IDs.
5. **Temporal Integrity**: `createdAt` and `updatedAt` must equal `request.time` on creation; `createdAt` is immutable on update and `updatedAt == request.time`.
6. **PII Isolation**: Reviews never store user email addresses; user-specific preferences and day-by-day itineraries are isolated inside `/users/{userId}/private/preferences` and `/users/{userId}/itineraryDays/{dayId}` accessible strictly by `request.auth.uid == userId`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Destination Creation**: Anonymous user attempts `create` on `/destinations/dest_1` -> `PERMISSION_DENIED`.
2. **Non-Admin Destination Manipulation**: Signed-in regular user attempts `update` or `delete` on `/destinations/dest_1` -> `PERMISSION_DENIED`.
3. **Draft Enumeration Scraping**: Non-admin user runs `list` on `/destinations` requesting `status == 'draft'` -> `PERMISSION_DENIED`.
4. **Email Spoofing Attack**: Unverified account (`email_verified == false`) with admin email attempts `create` on `/destinations/dest_1` -> `PERMISSION_DENIED`.
5. **Shadow Field Injection on Destination**: Admin attempts to write extra ghost field `isSponsored: true` -> `PERMISSION_DENIED` (`hasOnly` check).
6. **Oversized ID Poisoning**: Attacker attempts `get` or `create` with a 200-char invalid ID containing slashes/spaces -> `PERMISSION_DENIED` (`isValidId`).
7. **Orphaned Review Write**: Verified user attempts `create` on `/reviews/rev_1` with non-existent `destinationId: "non_existent_999"` -> `PERMISSION_DENIED` (`exists()` gate).
8. **Review Author Spoofing**: Verified user A attempts `create` on `/reviews/rev_2` with `authorId: "user_B"` -> `PERMISSION_DENIED`.
9. **Rating Out-of-Bounds Poisoning**: Verified user submits `rating: 99` or `rating: 0` -> `PERMISSION_DENIED`.
10. **Review Ownership Hijack on Update**: User A attempts `update` on User B's review -> `PERMISSION_DENIED`.
11. **Immutable Field Mutation**: User attempts to change `createdAt` or `destinationId` when updating their own review -> `PERMISSION_DENIED`.
12. **Cross-User Private Preference & Itinerary Access**: User A attempts `read`, `list`, or `write` on `/users/user_B/private/preferences` or `/users/user_B/itineraryDays/day_1` -> `PERMISSION_DENIED`.
13. **Itinerary Array & Day Out-of-Bounds Poisoning**: User attempts to write `dayNumber: 99` or >15 `destinationIds` -> `PERMISSION_DENIED`.
14. **Engagement Spam & Ownership Spoofing**: User A attempts to create `/destinationEngagements/userB_save_dest1` or modify another user's engagement record -> `PERMISSION_DENIED`.
