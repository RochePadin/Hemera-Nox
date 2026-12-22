# Hemera Nox · Architecture essentials

Start here for implementation context. The [glossary](../GLOSSARY.md) defines catalog, inventory and checkout terms. [PRD](PRD.md) sets scope, [Architecture](Architecture.md) gives the schema and algorithms, [API](API-Documentation.md) defines requests and responses, [Security](Security-Guidelines.md) defines protections and [AGENTS](../AGENTS.md) defines the workflow.

## Keep these decisions

Follow the [local workflow](Architecture.md#local-workflow). Edit files directly and use the terminal for local development and verification. Keep PostgreSQL on `127.0.0.1:55432`. VS Code and pgAdmin 4 are optional.

| Area | Decision |
|---|---|
| Product | English, Philippines, PHP integer centavos, Asia/Manila display and UTC persistence. Signature Hemera Nox plus fictional partner houses. |
| Scope | Local demo. Basic Finder, single warehouse and simulated checkout in MVP. Phases 7–10 add verified reviews, percentage coupons, [sales reports](API-Documentation.md#sales-reports) and [product recommendations](Architecture.md#phase-10-checks). Phase 11 adds [signature bottles](Architecture.md#phase-11-checks) and optional transitions. |
| Runtime | One Next.js 16 App Router application on Node 26 LTS, React 19, strict TypeScript, pnpm 12 and native PostgreSQL 19. [Version checks](Architecture.md#technology-and-compatibility) precede installation. |
| Server | Route Handler → strict Zod DTO → authorized service → Drizzle repository → PostgreSQL. Server Components call authorized read services directly. Transactions belong to services. |
| API | `/api/v1` for REST, `/api/auth/[...all]` for Better Auth. OpenAPI 3.1 at `/api/v1/openapi.json` and local Scalar at `/docs`. Custom writes require matching Origin and `X-HN-Request: 1`. |
| Identity | Server-checked database sessions. CUSTOMER owns purchases, ADMIN manages operations. Guest is a cookie-bound cart owner. Public sign-up cannot grant privileges. |
| Browser | Server-render first. URL for filters, TanStack Query for interactive server data, Zustand for transient shared UI, React Hook Form and Zod for drafts. |
| Visuals | Cormorant Garamond and DM Sans. Tailwind 4 with custom components over Radix Primitives. Use the [palette](PRD.md#identity-and-experience) and avoid styled kits. |
| Scene | One lazy R3F 9 canvas per active view with Three.js and Drei. Keep silhouettes bound to the approved image keys. GSAP ScrollTrigger controls the reversible [particle morph](Architecture.md#phase-116-checks). Pause timed scenery when hidden. Keep sound opt-in. Share [bottle readiness and fallback](Architecture.md#bottle-readiness-and-fallback) across both views. |
| Motion | Use one [storefront motion](Architecture.md#storefront-motion) decision for Finder, shelves, transitions, panorama and viewer. Motion animates the optional eclipse emblem. Preserve manual inspection in Reduced. |

## Preserve commerce invariants

- A brand makes fragrances. HEMERA, ETERNAL and NOX are overlapping collections. Notes have stages, accords have display order. A wishlist saves a fragrance. A cart buys a **variant** with a unique SKU, price and inventory.
- [Comparison](Architecture.md#phase-12-checks) owns the [Shortlist](../GLOSSARY.md#catalog) of up to three Fragrances, shared notes and suggestions. Validate each pick against the live catalog. Rank only selected in-stock sizes.
- Share [Variant selection](Architecture.md#variant-selection) across shelves, Finder, recommendations and product pages. Keep eligibility specific to each path. Honor active sold-out SKUs and [ask before replacing a stale selection](adr/0003-stale-bottle-links.md).
- Send [cart edits](Architecture.md#cart-edits) one at a time in each tab. Guest carts expire after 30 days. Merge once on sign-in. A cart reserves nothing. Show clipped quantities and stale lines. Finder ranks eligible in-stock fragrances using the [deterministic rules](Architecture.md#consistency-and-business-rules).
- Require a customer, server quote, PH address and `Idempotency-Key`. Add 15000 centavos shipping. Recheck the attempt before the cart, lock rows consistently and recompute all amounts.
- Use one [coupon](API-Documentation.md#coupons) schedule rule for admin labels and checkout. Only a live code qualifies. Replay committed attempts first. For a new order, lock the code last, recheck the time, round the merchandise discount down to centavos and snapshot the code and amount.
- Acceptance commits CONFIRMED (legacy PAID), immutable address and item snapshots, payment, first event, stock movements and cart clearing together. DECLINE records PAYMENT_FAILED and FAILED payment, preserving stock and cart. Retry an uncertain response with the same key and body.
- One [review](API-Documentation.md#verified-reviews) per customer and fragrance after delivery. Server-owned moderation starts PENDING. Public detail and averages use only APPROVED rows.
- Require an authorized viewer for [private orders and reviews](Architecture.md#private-order-and-review-history). Filters narrow the records. The viewer determines which fields may be shown.
- Keep [stock balances and movements](Architecture.md#stock-movements) together in the caller's transaction for every adjustment, sale and reversal.
- CONFIRMED or PAID → PROCESSING → SHIPPED → DELIVERED. Cancel before shipping, or inspect after a failed delivery. Follow [Phase 13](Architecture.md#phase-13-operations) for COD, staff rights, returns and approved attachments. Prevent negative balances and retain history.
- Sales use order creation time and current payment status. Revenue equals collections less completed refunds. Convert inclusive Manila dates to a half-open UTC interval of at most 366 days.

## Prove before handoff

Check [checkout recovery](adr/0001-checkout-recovery.md) through repeated throttling and reload, [catalog links](Architecture.md#consistency-and-business-rules) with mixed stock, and [browser requests](Architecture.md#browser-requests) with an unconfirmed adjustment. Compare live headers and status codes with the [operation registry](Architecture.md#operation-registry) and the written contract.

Run relevant lint, type and build checks, Vitest against isolated PostgreSQL, Playwright journeys, OpenAPI checks and a manual fallback review. Verify [moderation and sales independently](Architecture.md#independent-commerce-tests) and retain one full checkout journey. For commerce changes prove the last-unit race, replay, rejection of another customer's receipt and a rollback. See the [release gates](Architecture.md#verification-and-release-gates).
