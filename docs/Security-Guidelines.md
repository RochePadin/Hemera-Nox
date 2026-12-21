# Hemera Nox · Security guidelines

Apply these controls to the local demo, including direct HTTP calls, Server Component reads and tests. The [API contract](API-Documentation.md) defines inputs, errors and wire roles. [Architecture](Architecture.md) defines transactions and data ownership. Local development uses synthetic data and no payment provider.

## Trust boundaries and threats

| Boundary | What could go wrong | Required control and proof |
|---|---|---|
| Browser → store | Forged customer ID, role, price or stock | Resolve actor and price on the server. Reject extra fields in contract tests. |
| Guest → account | Another cart is attached or a merge is repeated | Opaque cookie, one-time consumption under lock, test replay and expiration |
| Session → resource | A buyer sees another receipt or an admin page leaks through caching | Owner-scoped query, role check, private no-store responses, two-account tests |
| Admin → database | Lost adjustment, mass assignment or accidental deletion | Field allowlists, expected state, transactional ledgers, archival and restrictive FKs |
| Browser → checkout | Duplicate placement, stale pricing or two buyers purchasing one unit | Customer-scoped idempotency, locked price and stock checks, independent connection tests |
| Content → DOM and logs | Script execution or exposure of addresses and tokens | Plain text rendering, local media allowlist, CSP and allowlisted log fields |

## Identity and sessions

1. Mount [Better Auth](https://better-auth.com/docs/integrations/next) only at `/api/auth/[...all]`. Use its email/password implementation, password hashing, cookie signing and database sessions. Keep one credential store. No custom password fields on the user profile, bearer token in browser storage or alternate admin login.
2. Validate email and name to the API limits. Accept passwords of 15–128 characters including spaces and Unicode. Do not trim, truncate or log passwords. Require current password and revoke other sessions on a password change. Return generic login failures and avoid disclosing account existence through application messages. Review [OWASP authentication guidance](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html).
3. Set server-owned user fields `role=CUSTOMER` and `status=ACTIVE` on sign-up. Exclude both from public writes at the auth configuration and request boundary. Reject unapproved profile fields, callback targets and auth operations. Limit navigation after sign-in to an explicit set of local paths. Disable unused flows including account deletion, external providers, email change and recovery in this demo. Test direct requests to the mounted catch-all.
4. Provision the first ADMIN via a local seed using the normal hashing path and a distinct operator identity. Refuse to promote an existing customer with a colliding email. Never accept a public admin flag or hardcode a default password. Create separate customer and admin browser contexts for demonstrations.
5. Configure [database sessions](https://better-auth.com/docs/concepts/session-management) with seven-day expiry and refresh no more often than every 24 hours. Disable session cookie caching. Resolve the session from request headers through Better Auth and check current user status and role from the database on every protected operation. Revoke the current server session and clear client data at logout. Do not treat cookie presence as authentication.
6. Reject session creation for suspended users. On suspension, update the user and revoke their sessions atomically. Gate access using current status even during concurrent sign-in. Revoke lingering sessions before reactivation and require a new login. Recheck status in sensitive transactions after acquiring locks. A stale or invalid session never grants access to customer data.
7. Use host-only HttpOnly cookies, SameSite=Lax, Path=/ and Secure on HTTPS. Allow non-Secure cookies only on explicit loopback HTTP for the local demo. Keep front end and API on the same origin. Playwright uses its own exact origin `http://localhost:3100` only with `DATABASE_URL` set to the isolated `TEST_DATABASE_URL` for `hemera_nox_test`. The application accepts one configured origin at a time. Always use separate browser contexts and cookie jars for tests. Do not put cookies, tokens or session IDs in URLs.

**Guest ownership.** Generate `hn_cart` server-side from 32 cryptographically random bytes. Store only its SHA-256 digest with a fixed 30-day expiry. Apply the same cookie flags. Never accept a raw cart identifier in a request body or query. A missing, expired or unknown token selects no existing cart. Replace it on the next successful write. Consume it only for the explicit authenticated merge and expire the cookie after commit. On logout leave the customer's cart in the database and clear private state. Never convert a customer cart to a guest cart.

## Permission matrix

Deny by default at the service boundary. Authorize before fetching a private representation, including direct service calls without a Route Handler. Use scoped repository predicates such as order ID **and** session user ID. Do not expose whether another customer's object exists. Follow [OWASP authorization guidance](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html).

| Action | Visitor | Active CUSTOMER | Active ADMIN |
|---|---|---|---|
| Public catalog, product recommendations, facets, Finder, approved reviews | Yes | Yes | Yes |
| Shopping cart | Own guest cookie | Own user cart and explicit merge | Deny |
| Wishlist, quote, placement, order history, review submission and history | Deny | Own only | Deny |
| Authenticated name, password and sign-out | Deny | Self | Self |
| Manage catalog, prices, stock, orders, reporting | Deny | Deny | Admin routes |
| View and suspend customers | Deny | Deny | Customer targets only |
| Review moderation and coupon management | Deny | Deny | Admin routes |
| Grant roles, edit snapshots, directly change payment state | Deny | Deny | Deny |

Use 401 for a missing valid session on protected routes, 403 for wrong role or known suspended identity and 404 for an inaccessible individual customer resource. A revoked session is invalid. A guest cookie never overrides a valid authenticated identity. Admin status controls can target CUSTOMER rows only. Recheck role in the write service. Navigation visibility, route groups and middleware redirects are conveniences.

For [private order and review history](Architecture.md#private-order-and-review-history), deny a read without an explicit authorized viewer. Filters can narrow the viewer's records but can never grant access or change the permitted fields. Scope pagination totals to the same records.

## HTTP and validation

- Bind to localhost. Configure the exact origin `http://localhost:3000` for the browser and Better Auth. Do not infer trust from client-supplied forwarding headers. Preserve [Better Auth's built-in protections](https://better-auth.com/docs/reference/security). Scope application mutation rules to `/api/v1` so the native auth client continues to work.
- For custom unsafe methods require the exact configured Origin and `X-HN-Request: 1`, reject missing, null or foreign origins and reject cross-site Fetch Metadata when present. No wildcard CORS, reflected origins or credentialed third-party origins. Reject form-encoded and text bodies. Do not mutate business state on GET. Test missing headers even for DELETE. See [OWASP CSRF prevention](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html).
- Cap custom JSON at 64 KiB, measuring bytes while reading and rejecting excess even without Content-Length. Enforce deadlines and bound pagination and filter lengths. Validate path, query, headers and body using strict Zod schemas. Treat unknown fields, unexpected arrays, duplicate keys in scalar queries, unsafe integers and out-of-range values as errors. Validate enum transitions again in the service. Reject prohibited fields rather than passing entire request objects to Drizzle.
- Rate-limit locally with bounded, expiring in-process counters. Explicitly enable [Better Auth throttling in development](https://better-auth.com/docs/concepts/rate-limit). Start at 5 sign-in or sign-up attempts per minute per source and operation, 10 placement requests per customer per minute, 30 Finder requests per source per minute and 120 other custom requests per actor or source per minute. Use a trusted local source key when client IP is unavailable. Never trust arbitrary forwarded IPs. Return 429 and Retry-After on custom routes. Counters reset on restart and cover this single process only.
- Use explicit DTO projections. Omit credentials, session tokens, guest digests, internal hashes and private moderation fields. Only the owner and permitted operators see a shipping address. Apply no-store to auth and private responses. Clear all private TanStack Query caches when identity changes. Avoid request-specific data in shared caches.
- Return the documented error envelope for custom failures. Include no SQL, stacks, internal paths or raw library exceptions. Preserve native auth responses. Restrict Scalar requests to same-origin `/api/v1/` paths. Disable external proxying, telemetry, chat and authentication persistence. Never enter session cookies manually. Keep Postman cookie jars and local environments out of shared exports. See [OWASP REST guidance](https://cheatsheetseries.owasp.org/cheatsheets/REST_Security_Cheat_Sheet.html).

## Database, inventory and checkout

- Keep PostgreSQL on loopback. Separate owner/migrator, application and test permissions. The runtime role needs only schema usage and required data operations. No schema changes, superuser rights or general deletion of history. Allow insert and select only on ledger and event rows. Restrict order item writes to insert, and order and payment updates to fulfillment or refund fields. Keep credentials and SQL server-side.
- Use bound Drizzle parameters. Map sortable names to known columns and escape wildcard characters in literal searches. Maintain FKs, uniqueness, check constraints and indexes through reviewed migrations. Reject destructive schema changes without an explicit preservation plan. Run teardown only against the verified isolated test database.
- Require an active ADMIN for the overview and [sales API](API-Documentation.md#sales-reports). Validate both UTC bounds before querying. Reject periods longer than 366 days. Return aggregate counts and amounts only, with no customer identifiers, addresses or order details. Keep the response uncached.
- Accept only a validated address, expected quote and simulation outcome. Never accept card numbers, security codes, bank information, true payment tokens, shipping overrides or user-selected order status. Test unknown fields using harmless placeholders. Never log rejected bodies.
- For every checkout, use the [placement transaction](Architecture.md#consistency-and-business-rules). Lock the current user before checking their attempt key and canonical request hash. Compare receipts only within this owner scope. Replay identical requests without consuming stock or creating another order. Reject changed bodies under a committed key.
- Lock cart and relevant catalog and inventory rows in the documented order. Recompute all prices, stock, coupon eligibility, shipping and totals. Check every item. Reject changed quotes and invalid quantities. Require guarded stock updates, one ledger entry per affected line and nonnegative balances. No external I/O while holding locks.
- Restrict coupon history, creation and changes to active administrators. Reject code edits, client percentages at checkout and stacked codes. Lock and validate edits against the current row. At placement acquire the coupon lock after inventory and evaluate server time. Reject unknown, disabled and out-of-window codes with the same error. Include the code in the attempt hash when present. Keep the order's code and discount immutable and refund the recorded payment amount. Never log coupon codes.
- Approval, snapshots, events, payment, stock and cart clearing commit together. Declines create failed receipts with no stock movement. An unexpected failure rolls back all writes. Only authorized pre-shipment cancellation, inspected warehouse returns and authorized case settlements can refund. Restore delivered stock only for inspected resale units. Repeated or racing cancellation must never double-restock. No stock or price mutations from public endpoints.
- For reviews, lock and recheck the actor before a write. Verify delivery through that customer's order items and the variant's immutable parent. Derive the author, initial status, moderator and times on the server. Limit runtime inserts to author, fragrance, rating and body. Limit updates to moderation fields. A database unique constraint prevents repeat submissions. Exclude unpublished reviews from both public queries and rating aggregates. Expose moderator and customer identifiers only to administrators. Reviewers should omit personal details and moderators should reject content that discloses them.
- Validate inventory delta and expected balance together. Record operator, reason, timestamp and result. Use status events for fulfillment attribution. Log customer status changes and moderation actions by internal actor and target IDs with no free-text content.

## Frontend and assets

Keep [pending cart edits](Architecture.md#cart-edits) in memory for the current owner only. Discard unsent edits on sign-out or a change of account. Ignore previous-owner responses and reload the current cart. Never transfer a pending guest edit to a customer session.

Keep `hn-compare` in session storage for this tab only. Accept up to three distinct public fragrance IDs with a validated name, approved image key and SKU. Resolve purchases against current public products and active variants. Keep prices, stock, wishlist flags, cart data, account identifiers and preferences for recommendations out of this list. Allow the exact local path `/compare` for sign-in return. Treat the shortlist as public browsing state, independent of the signed-in account.

The footer may store the non-sensitive `hn-page-transitions` preference (`on` or `off`). The same rules apply to `hn-experience` (`full`, `simplified` or `reduced`). Keep these settings independent of identity. Start ambient audio only on a visitor action. Synthesize it locally and close the audio context on exit. If storage fails, keep the choice in memory. Only the fixed set of catalog image keys selects geometry. Treat label names as text in both HTML and canvas.

Render catalog, address and review text using escaped React interpolation. Do not insert untrusted HTML, CSS or script. Resolve image keys through a local manifest. Reject arbitrary URLs, filesystem paths, embedded external model references and unreviewed scripts. Treat generated assets as untrusted until their format, dimensions, size, references and usage rights are checked. Use [private media storage](Media.md) for validated attachments.

Use [Next.js CSP guidance](https://nextjs.org/docs/app/guides/content-security-policy) for a nonce-based script policy and dynamic rendering. Start with self-only resources, per-request script nonces, no plugins or framing, a restricted base URI and same-origin forms and connections. Permit only the specific local fonts, textures and styles needed. Test Radix, Motion, WebGL and the bundled Scalar page. Isolate development hot-reload allowances to development. Set `X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin` and disable unused camera, microphone and geolocation permissions. Verify page navigation and hydration with policies enforced.

## Secrets, logs and release checks

Use ignored local environment files for `DATABASE_URL`, `TEST_DATABASE_URL`, `MIGRATION_DATABASE_URL`, `BETTER_AUTH_URL`, `BETTER_AUTH_SECRET` and seed-only `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD`. Generate a unique secret from at least 32 random bytes per environment following [Better Auth installation guidance](https://www.better-auth.com/docs/installation). Keep seed credentials out of normal runtime. Never prefix secrets with `NEXT_PUBLIC_` or place them in examples, commits, browser bundles or screenshots. Rotate exposed credentials and invalidate affected sessions.

Better Auth uses a [custom logger](https://www.better-auth.com/docs/reference/options) that records only a severity and a fixed event code. Database exceptions can include raw session values, so discard the library message and nested arguments. Keep old development logs private.

Configure Pino with an allowlist of timestamp, level, request ID, route template, method, status, duration, safe error code and necessary audit identifiers. Redact headers, cookies, tokens, credentials, emails, query strings, names, addresses, notes and bodies, including nested exceptions. Use fictional data, restrict access to local logs and remove disposable logs and fixtures after testing. Preserve ledger and receipt integrity for the retained demo database.

Before accepting a feature, demonstrate anonymous, wrong-role, suspended and non-owner denial. Include expired cookies, failed CSRF checks, privilege-field rejection, input limits, throttling, safe rendering, log redaction and no-store assertions. Run the transaction and browser cases from [Architecture](Architecture.md#verification-and-release-gates). A local demo does not establish readiness for public deployment or real customer data.

## Phase 13 permissions and history

Apply the [profile matrix](superpowers/specs/2026-12-20-phase-13-design.md#access-and-activity-history) on server reads, mutations, exports and evidence. Recheck the live profile when locking a writer. Serialize staff changes and revoke sessions on suspension or reassignment. Super access cannot derive from registration. Require protected explanations for rejection, suspension, adjustments and refunds. Keep session credentials, identifiers for sessions, file paths, free text, addresses and coupon codes out of activity and request logs. Scope exports before formatting and neutralize spreadsheet formulas.

Only the local owner can migrate or load demonstration history. Keep demo credentials inside ignored .local and use synthetic accounts. No payment secrets, functional payment codes, provider redirects or real funds. Cap settlements by collection. Never grant runtime UPDATE or DELETE on audit, refund, inspection or timeline entries. Uploads require a signed-in buyer and matching request origin. Check access again on every file request including ranges.
