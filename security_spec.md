# SmartPick Firestore Security Specification

## 1. Data Invariants
1. **Product Integrity**: Every document in `/products/{productId}` must have a valid `https://` `temu_link` (10–1500 chars), positive `original_price` and `offer_price` (`offer_price <= original_price`), integer `discount_percent` in `[0, 100]`, non-negative integer `clicks`, and server-enforced `created_at == request.time` on creation.
2. **Admin-Only Catalog Mutations**: Only the verified admin email (`request.auth.token.email_verified == true && request.auth.token.email == 'modernworld891@gmail.com'`) can create or delete products, or modify product details.
3. **Click Counter Isolation**: Any visitor may increment `clicks` by strictly `+1` (`incoming().clicks == existing().clicks + 1`) via `affectedKeys().hasOnly(['clicks'])`, without changing any other field.
4. **PII Isolation (`/users/{userId}`)**: User documents contain `email`, `name`, and `photo`. Reads (`get`) are strictly limited to `request.auth.uid == userId` or `isAdmin()`. Blanket `list` queries on `/users` are denied for non-admins.
5. **Bounded Saved List & No Shadow Fields**: `saved_products` is strictly bounded to `<= 100` string IDs, and every write validates exact allowed keys via `keys().hasAll(...)` / `keys().hasOnly(...)` / `affectedKeys().hasOnly(...)`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Non-admin product creation**: Unauthenticated or non-admin user tries to `create` `/products/p1` -> `PERMISSION_DENIED`.
2. **Ghost/shadow field on product create**: Admin creates `/products/p1` with extra field `isFeatured: true` -> `PERMISSION_DENIED`.
3. **Unsafe affiliate link (`javascript:` or `http://`)**: Product with `temu_link: "javascript:alert(1)"` or `"http://temu.to/abc"` -> `PERMISSION_DENIED`.
4. **Price inversion or negative price**: Product with `offer_price: 50, original_price: 20` or negative price -> `PERMISSION_DENIED`.
5. **Arbitrary click manipulation**: Visitor updates `clicks` from `5` to `9999` or `-1` -> `PERMISSION_DENIED`.
6. **Piggybacked field on click increment**: Visitor updates `clicks: existing.clicks + 1` AND `temu_link: "https://evil.com"` -> `PERMISSION_DENIED`.
7. **Spoofed timestamp on create**: Admin creates product with backdated `created_at` instead of `request.time` -> `PERMISSION_DENIED`.
8. **Unverified email spoofing**: Caller token has admin email but `email_verified: false` -> `PERMISSION_DENIED`.
9. **Cross-user PII read**: User A calls `get` on `/users/userB` -> `PERMISSION_DENIED`.
10. **Blanket users list scraping**: Non-admin user runs `list` on `/users` -> `PERMISSION_DENIED`.
11. **Identity spoofing on user create**: User A creates `/users/userA` with `uid: "userB"` or extra `isAdmin: true` -> `PERMISSION_DENIED`.
12. **Unbounded saved_products overflow / type poisoning**: User updates `/users/userA` with `saved_products` containing `101` items or non-string first element `[123]` -> `PERMISSION_DENIED`.
