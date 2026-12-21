# CubeRush Firestore Security Specification

## 1. Data Invariants
1. Public catalog collections (`/patterns`, `/algorithms`, `/finger_tricks`, `/guide_steps`, `/catalog_meta`) contain zero PII and are readable by everyone, but writable only by the verified admin account (`email_verified == true` and matching bootstrapped admin email).
2. Private user progress (`/users/{userId}`) is strictly readable and writable only by the matching authenticated owner (`request.auth.uid == userId`). No user list queries are allowed.
3. Solve records (`/users/{userId}/solves/{solveId}`) obey the Master Gate invariant: the parent `/users/{userId}` document must exist, `ownerId` must equal `userId` and `request.auth.uid`, and `list` queries enforce `resource.data.ownerId == request.auth.uid`.
4. All string and array fields enforce strict bounded lengths, all IDs match `^[a-zA-Z0-9_\-]+$`, and all timestamps strictly validate against `request.time`.
5. No ghost/shadow fields are allowed on create (`keys().hasOnly(...)`) or update (`affectedKeys().hasOnly(...)`).

## 2. Dirty Dozen Adversarial Payloads
1. Unauthenticated write to `/patterns/classic-checkerboard` -> `PERMISSION_DENIED`.
2. Non-admin verified user write to `/patterns/classic-checkerboard` -> `PERMISSION_DENIED`.
3. Spoofed admin email with `email_verified: false` writing `/catalog_meta/status` -> `PERMISSION_DENIED`.
4. Pattern with 10 stickers instead of 9 or invalid category -> `PERMISSION_DENIED`.
5. Ghost field `isAdmin: true` injected on `/users/{uid}` create -> `PERMISSION_DENIED`.
6. User A attempting `get` or `update` on `/users/{userB}` -> `PERMISSION_DENIED`.
7. Blanket `list` query on `/users` -> `PERMISSION_DENIED`.
8. Solve record with spoofed `ownerId` different from `request.auth.uid` -> `PERMISSION_DENIED`.
9. Solve record created without parent `/users/{uid}` existing -> `PERMISSION_DENIED`.
10. Solve record with client-forged `createdAt` not matching `request.time` -> `PERMISSION_DENIED`.
11. Poisoned 500-char document ID on `/patterns/{badId}` or `/users/{uid}/solves/{badId}` -> `PERMISSION_DENIED`.
12. Unbounded `learnedIds` array (> 120 entries) or invalid penalty enum on solve update -> `PERMISSION_DENIED`.
