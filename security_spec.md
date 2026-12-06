# Pharmacy Inventory Security Specification

## 1. Data Invariants
1. All writes require an authenticated user with a verified email (`request.auth != null && request.auth.token.email_verified == true`).
2. User profiles in `/users/{userId}` are strictly PII-isolated: only the owner (`request.auth.uid == userId`) or a verified admin may `get` a profile. Regular staff cannot `list` all user profiles or escalate their own `role` to `admin` unless they are the bootstrapped admin email (`olivernathaniel523@gmail.com`) or hold an `/admins/{uid}` document.
3. All inventory items, stock movements, and sales must include `workspaceId == 'main-pharmacy'`, exact allowed keys (`hasAll` + `hasOnly`), bounded string lengths, non-negative quantities, and server-validated timestamps (`request.time`).
4. `createdAt` and `itemId` are immutable once created. `stock_movements` and `sales` are append-only audit trails for non-admin staff.
5. `allow list` rules explicitly validate `resource.data.workspaceId == 'main-pharmacy'` alongside verified staff membership (`exists(/databases/$(database)/documents/users/$(request.auth.uid))`), never delegating security to client queries.

## 2. Dirty Dozen Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Unauthenticated read/write**: Any read or write to `/inventory_items/MED-0001` when `request.auth == null`.
2. **Unverified email write**: Creating an inventory item with `request.auth.token.email_verified == false`.
3. **Self-escalation to admin**: Non-admin user creating `/users/{uid}` with `role: "admin"`.
4. **Cross-user PII snooping**: User A calling `get` on `/users/userB` or `list` on `/users`.
5. **Shadow field injection**: Updating `/inventory_items/MED-0001` with an extra unlisted key `isApproved: true`.
6. **Negative stock poisoning**: Creating or updating an item with `shelfQty: -5` or `warehouseQty: -1`.
7. **Timestamp spoofing**: Creating a stock movement with a backdated client timestamp instead of `request.time`.
8. **Immutability bypass**: Updating `createdAt` or `itemId` on an existing `/inventory_items/MED-0001`.
9. **Path ID poisoning**: Writing a document with a 200-character ID or invalid characters like `MED$001`.
10. **Identity spoofing in audit log**: Creating a `/stock_movements/{id}` where `performedByUid != request.auth.uid`.
11. **Oversized string DoS**: Writing a `name` or `notes` string exceeding `maxLength` (e.g., 5000 characters).
12. **Audit log tampering**: Non-admin attempting `update` or `delete` on `/stock_movements/{id}` or `/sales/{id}`.
