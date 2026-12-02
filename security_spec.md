# ArsipHub Firestore Security Specification

## Data Invariants
1. Every document in `/letters/{letterId}` must have a valid ID (`^[a-zA-Z0-9_\-]+$`, length <= 128), belong to `sharedWorkspace == 'arsiphub-main'`, carry valid archival retention bounds (`1970 <= tahunMulai <= 2150`, `1970 <= tahunMusnah <= 2200`, `0 <= masaRetensiTahun <= 100`), and use server timestamps (`request.time`) on `createdAt` and `updatedAt`.
2. Every attachment chunk in `/letters/{letterId}/chunks/{chunkId}` must be bounded below Firestore's document limit (`data.size() <= 650000`) and reference an existing parent `/letters/{letterId}` document on create and get.
3. No unauthenticated read or write access is permitted anywhere in Firestore (`request.auth != null`).
4. `authorUid`, `createdAt`, `id`, and `sharedWorkspace` are immutable after document creation.
5. Every document in `/roleAccounts/{accountId}` must use one of the 4 built-in role usernames as `accountId`, store only salted hashes (no plaintext passwords or PII), and restrict updates to password hash rotation fields only (no deletions).

## Dirty Dozen Test Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated `get` or `list` on `/letters` (`request.auth == null`).
2. `list` query on `/letters` missing `where('sharedWorkspace', '==', 'arsiphub-main')`.
3. `create` on `/letters/invalid$id!` with disallowed characters in document ID.
4. `create` on `/letters/{id}` with forged `authorUid` not matching `request.auth.uid`.
5. `create` on `/letters/{id}` with extra shadow field `isAdmin: true`.
6. `create` on `/letters/{id}` with client-forged `createdAt` not equal to `request.time`.
7. `create` on `/letters/{id}` with oversized `perihal` string (> 300 chars).
8. `create` on `/letters/{id}` with invalid `statusArsip` value outside allowlist.
9. `update` on `/letters/{id}` attempting to mutate immutable `createdAt` or `authorUid`.
10. `update` on `/letters/{id}` modifying unallowlisted field combination or exceeding `tahunMusnah` bounds (> 2200).
11. `create` on `/letters/nonexistent/chunks/c0` where parent `/letters/nonexistent` does not exist.
12. `create` or `delete` on `/roleAccounts/sekretaris1` attempting to forge `username != accountId`, mutate `role`, or delete a role account.
