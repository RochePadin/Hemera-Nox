# Hemera Nox · Architecture

This is the implementation design for the local portfolio demo. [Product requirements](PRD.md) own scope, the [REST contract](API-Documentation.md) owns wire types and [security guidelines](Security-Guidelines.md) own controls. [Architecture essentials](Architecture%20essentials.md) is the short entry point.

## System and boundaries

One Next.js App Router process on the Node.js runtime serves pages, Better Auth and REST. PostgreSQL is the durable store. Keep catalog, discovery, shopping, checkout, fulfillment and administration in one deployable unit so the order and stock write can commit together. Use a single origin, local assets and synchronous simulated payments.

```mermaid
flowchart TD
    Browser[Browser] --> Pages[App Router pages and layouts]
    Browser --> Auth[Better Auth handler]
    Browser --> Rest[Versioned route handlers]
    Pages --> Services[Server application services]
    Rest --> Services
    Services --> Policy[Session and resource policy]
    Policy --> AuthLib[Better Auth server API]
    Auth --> AuthLib
    Services --> Repos[Module repositories]
    Repos --> DB[(PostgreSQL)]
    AuthLib --> DB
```

- Route handlers parse HTTP, enforce request limits and origin checks, validate with Zod, resolve identity, invoke a service and translate the result to a response. Use `/api/v1` for application operations and `/api/auth/[...all]` for Better Auth's GET and POST handler.
- Server Components call the same authorized read services directly with the current request context. Avoid HTTP calls back into the same process. Mutations cross the documented HTTP boundary. Keep server modules out of browser imports.
- Services own access decisions, calculations and transactions. A repository accepts the active Drizzle transaction or database handle, exposes focused queries and returns rows. Never open an independent connection inside a transaction. Map rows to explicit response fields.
- Admin screens call the existing domain services under an admin policy. They do not maintain a second set of prices or stock. The first version needs no service bus, external cache, search cluster or background worker.

| Module | Owns | May read or invoke |
|---|---|---|
| Identity | Session context, customer status, roles | Better Auth with Drizzle adapter |
| Catalog | Brands, collections, fragrances, notes, accords, variants, visibility | Inventory availability |
| Discovery | Finder scoring and explanations | Public catalog projection |
| Shopping | Carts, guest merge, wishlist | Identity, variants and stock |
| Inventory | [Balance and movement writes](#stock-movements) for adjustments, sales and reversals | Variant identity and order item references |
| Checkout | Quotes and placement transaction | Shopping, catalog, inventory, orders, simulated payment, optional coupon |
| Orders | Snapshots, status events, payment outcome, cancellation | Inventory reversal and identity |
| Admin reporting | Aggregate reads and customer management views | Authorized projections from the above |
| Reviews | Verified submissions, visibility, ratings and moderation | Published catalog, identity and delivered order items |
| Coupons | Admin schedules, enablement and eligibility | Checkout locks the code and snapshots the discount |

### Operation registry

Define the required checkout key, creation locations and replay status once in the existing v1 registry in `src/contracts/catalog-api.ts`. The HTTP handler enforces these rules and the OpenAPI generator publishes them. Keep customer authorization, request comparison and the decision to create or replay an order inside the [placement transaction](#consistency-and-business-rules). The handler maps that decision to the [documented response](API-Documentation.md#checkout-and-orders).

## Technology and compatibility

Selection recorded 2026-12-12. Phase 1 declares the identity and UI dependencies in `package.json` and pins the resolved graph in `pnpm-lock.yaml`. The table includes recommendations for later phases.

| Concern | Baseline and rationale |
|---|---|
| Runtime | [Node.js 26 LTS](https://nodejs.org/en/blog/release/v26.15.1) (local 26.15.1), [pnpm 12](https://pnpm.io/installation) (local 12.29.0), TypeScript strict mode. Keep the Node major aligned across the package engine, `@types/node` and GitHub Actions. |
| Web | [Next.js 16.5.1](https://registry.npmjs.org/next/latest) App Router with [React 19.3.1](https://registry.npmjs.org/react/latest) and matching React DOM. [Next.js installation](https://nextjs.org/docs/app/getting-started/installation) specifies Node ≥20.9. The selected Next release accepts React 19. |
| Visual system | Tailwind CSS 4, unstyled Radix UI Primitives, custom React components, local Cormorant Garamond and DM Sans. No shadcn/ui or styled kits. |
| Scene | [Three.js 0.187.0](https://registry.npmjs.org/three/latest), [React Three Fiber 9](https://r3f.docs.pmnd.rs/getting-started/installation), [Drei 10.7.9](https://github.com/pmndrs/drei/releases). [Fiber 9.8.1](https://github.com/pmndrs/react-three-fiber/blob/v9.8.1/packages/fiber/package.json) accepts React and React DOM ≥19 and <19.4 with Three ≥0.156. [Drei 10.7.9 peers](https://github.com/pmndrs/drei/blob/v10.7.9/package.json) require Fiber 9, React 19 and Three ≥0.159. Prefer WebGL and avoid prerelease renderers. |
| Motion | GSAP 3 with ScrollTrigger for scene progress, Motion for UI transitions. Use native scrolling initially. Lenis is optional after measurement. |
| Forms and state | React Hook Form with Zod 4 and TanStack Query 5.108.7 (MIT) for the live cart and checkout quote. Reserve Zustand 5 for shared transient UI when needed. |
| Data | Native [PostgreSQL 19](https://www.postgresql.org/support/versioning/) with [Drizzle ORM 0.45.4 and Drizzle Kit 0.31.11](https://github.com/drizzle-team/drizzle-orm/releases), [node-postgres](https://orm.drizzle.team/docs/get-started-postgresql) via `pg`. Use the stable line while 1.0 is a release candidate. |
| Identity | [Better Auth 1.7.30](https://github.com/better-auth/better-auth/releases), matching [Drizzle adapter](https://www.better-auth.com/docs/adapters/drizzle) with PostgreSQL provider and [Next.js integration](https://better-auth.com/docs/integrations/next). The [tagged adapter](https://github.com/better-auth/better-auth/blob/v1.7.30/packages/drizzle-adapter/package.json) accepts Drizzle ORM ^0.45.2. [Better Auth's manifest](https://github.com/better-auth/better-auth/blob/v1.7.30/packages/better-auth/package.json) also permits Kit ≥0.31.4, Next 16 and React 19. |
| Contracts | REST JSON, OpenAPI 3.1, locally bundled [Scalar React reference](https://scalar.com/products/api-references/integrations/nextjs), Postman for manual flows. Phase 6 pins `@scalar/api-reference-react` 0.9.104 and the test validator `@scalar/openapi-parser` 0.29.35. Both are MIT licensed and require Node ≥22. The React adapter accepts React 18 or 19. Its internal renderer uses Vue 3, the adapter shipped by `vue-demi`, so its switching script is disabled. Strict peer resolution and the frozen lockfile passed with one React and one Three installation. |
| Quality | [Vitest 5.1.2](https://registry.npmjs.org/vitest/latest) for unit and database integration tests, [Playwright 1.66.0](https://registry.npmjs.org/playwright/latest) for E2E, Pino for structured server logging, ESLint with Next rules and Prettier. Git and GitHub for version control. Docker Compose is optional. |

Use the latest stable compatible patch within each proposed line at implementation. For unpinned tools select a stable release after checking Node engines, TypeScript support and published peers. Inspect `pnpm view <package>@<version> engines peerDependencies`, resolve with strict peer checks and inspect duplicate React and Three versions. Verify the production build, an auth round trip with migrations on PostgreSQL 19, a render with Drei and the checkout race before freezing versions. Published support alone cannot establish that the full combination runs. Document any required adjustment here. Never suppress conflicts or rely on floating prereleases.

### Phase 1 compatibility notes

- Keep ESLint 9 while the installed import, accessibility and React plugins declare peer support only through 9. Revisit the deprecated release when their peer ranges allow the same newer major.
- Drizzle Kit 0.31.11 still brings in the deprecated esbuild-kit loader and core utilities. The workspace pins only that utility's esbuild to 0.25.12, the version already used by Drizzle Kit, to address [GHSA-67mh-4wv8-2f99](https://github.com/advisories/GHSA-67mh-4wv8-2f99). Remove the override once the upstream path is fixed. Recheck migration generation, the build and `pnpm audit` on upgrades.
- Next.js managed agent instructions and upgrade reminders are disabled in this project to keep the root AGENTS.md under project control. Check dependency advisories explicitly when maintaining the lockfile.

## Intended project layout

```text
AGENTS.md
.githooks/                    repository Git hooks
docs/                         reference documents and decision records
scripts/                      local workspace, database and test runners
src/
  app/
    page.tsx                  home
    (store)/                  catalog, houses, collections, finder, cart, wishlist, checkout
    (account)/                sign-in, registration, account and orders
    admin/                    dashboard and management routes
    api/auth/[...all]/        Better Auth route
    api/v1/                   resource handlers, admin subtree, openapi.json
    docs/                     Scalar page
  catalog/                    pure Variant selection and ranking for browser and server
  components/                 brand primitives and shared compositions
  features/                   customer/admin UI and client hooks by domain
  scene/                      bottle, lights, timeline, quality fallback
  contracts/                  public Zod schemas, DTOs, OpenAPI operations
  server/
    auth/                     configuration, actor resolution and policies
    db/                       pool, schema and transaction access
    modules/                  catalog and commerce services and repositories
drizzle/                      reviewed SQL migrations
public/                       local approved media and fonts
tests/                        integration fixtures and browser scenarios
```

Colocate unit tests with the logic they cover. Use PascalCase for components and camelCase for functions and JSON. Follow reviewed migrations for database naming. Use App Router route groups for presentation and layouts. A layout redirect helps navigation but cannot protect an operation.

## Pages, data and rendering

- `/`, `/fragrances`, `/fragrances/[slug]`, `/brands/[slug]`, `/collections/[slug]` and `/finder` are public. Render indexable copy and a useful first view on the server. Catalog query parameters are canonical, including filters, sort and page. A filter change resets page to one.
- `/cart` supports visitors. `/sign-in` and `/register` return to an allowlisted local path. On authentication merge guest contents before proceeding. `/wishlist`, `/checkout`, `/account` and `/account/orders/[id]` require a customer. Show order history at `/account/orders` and private review history at `/account/reviews`.
- `/admin` shows links by profile for catalog, inventory, orders, customers, reviews, coupons, returns, staff and activity. Use custom components and the [same identity](PRD.md#identity-and-experience) on both sides of the store. Avoid generic dashboard templates. Preserve semantic HTML, labelled controls, keyboard navigation, visible focus, contrast and focus restoration.
- Use request-time reads for stock, prices, account data and dashboard totals. Cache only immutable media initially. Keep private queries scoped by actor and clear them on logout or account change. Hydrate interactive reads from the same DTO where useful. Invalidate cart, orders, available stock and reporting after relevant mutations. Never optimistically confirm a sale.
- Store filters in the URL, drafts in React Hook Form, shared UI flags in Zustand and authoritative commerce data in PostgreSQL. Do not mirror the cart in local storage. Reuse shared input schemas and revalidate independently on the server.

### Storefront motion

The [experience module](../src/scene/experience.ts) resolves the [motion preference](../GLOSSARY.md#storefront-motion) for the whole storefront. Apply live system reduction first, then the shopper’s choice, then Full. A system override leaves the shopper’s saved choice intact. Keep a choice in memory if storage fails.

React and CSS use the same effective mode. Keep the system safeguard before the page becomes interactive. In Reduced, skip Finder step movement and fades, shelf zoom on hover or focus, the eclipse, continuous scenery and automatic bottle movement. Preserve visible focus, immediate feedback and manual 3D. Keep the Page transitions switch independent. Switching it off affects only the eclipse.

If Reduced takes effect during product entry, cancel the entrance and automatic camera movement immediately. Keep the selected size, current view and focus. Stay in manual mode for the rest of that opening, even if the model finishes loading or the system allows motion again. Apply the current preference on the next opening. Never replay a skipped entrance or eclipse.

Verify [HN-20](PRD.md#phase-115--living-landscape-and-product-entrance-hn-20) with device motion allowed and Reduced saved, then with Full saved and system reduction enabled. Check Finder, shelf, panorama and viewer in both cases. Exercise blocked storage and a live system change.

### Browser requests

Storefront and admin screens share one request module for [v1 transport](API-Documentation.md#transport-access-and-notation), including the catalog editor. It sends same-origin requests, sets the write header even for bodyless writes and sets the JSON content type only for JSON bodies. Validate the documented success status and complete response shape before reporting success. Accept an empty 204 only where declared. Keep Better Auth’s native responses and Scalar’s same-origin raw response handling separate.

Use `request` from `@/features/commerce/request` for browser calls to v1. ESLint checks direct access to global `fetch` in UI code. The shared transport, Better Auth forms and Scalar reference have dedicated exceptions. Route handlers stay server-side.

Preserve HTTP status, validated error code, message, field errors, request ID and retry delay when present. Distinguish a confirmed rejection from a lost or malformed response. The request module never repeats a mutation automatically. Each screen owns its messages, navigation and recovery.

- Checkout retains an uncertain attempt under the [recovery rules](#consistency-and-business-rules).
- The catalog editor shows field feedback for a valid 422. After an unconfirmed inventory write, show “Save unconfirmed” and require a successful refresh of the latest balance and movement history before allowing another adjustment. Never infer failure from a missing confirmation.

## Persistence model

Use UUID primary keys for business tables. Better Auth identifiers are opaque text matching the generated schema. Use `timestamptz` in UTC, server creation times and updated times for mutable resources. In the tables below `→` denotes a foreign key. Business fields are required unless marked `?`. Enforce closed sets with database checks or enums matching the [API types](API-Documentation.md). Use integer centavos for unit prices and bigint for extended amounts, with checked conversion to safe JSON integers. Never use binary floating point for money.

```mermaid
erDiagram
    AUTH_USER ||--o{ SESSION : opens
    AUTH_USER ||--o{ ACCOUNT : authenticates
    BRAND ||--o{ FRAGRANCE : makes
    FRAGRANCE ||--o{ FRAGRANCE_COLLECTION : joins
    COLLECTION ||--o{ FRAGRANCE_COLLECTION : curates
    FRAGRANCE ||--o{ FRAGRANCE_NOTE : describes
    NOTE ||--o{ FRAGRANCE_NOTE : appears
    FRAGRANCE ||--o{ FRAGRANCE_ACCORD : expresses
    ACCORD ||--o{ FRAGRANCE_ACCORD : defines
    FRAGRANCE ||--o{ VARIANT : offers
    VARIANT ||--|| INVENTORY : has
    INVENTORY ||--o{ STOCK_MOVEMENT : records
    AUTH_USER o|--o| CART : owns
    CART ||--o{ CART_ITEM : contains
    VARIANT ||--o{ CART_ITEM : selected
    AUTH_USER ||--o{ WISHLIST_ITEM : saves
    FRAGRANCE ||--o{ WISHLIST_ITEM : saved
    AUTH_USER ||--o{ ORDERS : places
    ORDERS ||--|{ ORDER_ITEM : captures
    VARIANT ||--o{ ORDER_ITEM : references
    ORDERS ||--|| PAYMENT : simulates
    ORDERS ||--|{ ORDER_EVENT : tracks
    ORDER_ITEM o|--o{ STOCK_MOVEMENT : explains
    AUTH_USER ||--o{ REVIEW : writes
    AUTH_USER o|--o{ REVIEW : moderates
    FRAGRANCE ||--o{ REVIEW : receives
    COUPON o|--o{ ORDERS : discounts
```

### Identity and catalog

| Tables | Fields and invariants |
|---|---|
| Better Auth `user`, `session`, `account`, `verification` | Generate from pinned auth config. Preserve unique email and session token, account/provider identity uniqueness, user FKs and expiry lookups. Add server-owned user `role` default CUSTOMER and `status` default ACTIVE. User rows with CUSTOMER are customers. Verification keys are library-owned and omitted from the relationship diagram. |
| `brands` | id, unique slug, name, story, kind HOUSE or PARTNER, archivedAt?. Partial unique index on HOUSE. Seed Hemera Nox once, protect its identity. |
| `collections` | id, unique slug, name, story, archivedAt?. Protect the seeded hemera, eternal and nox slugs and prevent their archival. |
| `fragrances` | id, brandId → brands, unique slug, name, story, imageKey, family, intensity, moods[], occasions[], status. Constrain tags to Finder vocabulary. |
| `notes`, `accords` | id, unique normalized name. Reject deletion while referenced. |
| `fragrance_collections` | Composite PK (fragranceId → fragrances, collectionId → collections). Index reverse membership. |
| `fragrance_notes` | PK (fragranceId → fragrances, noteId → notes, stage), position, unique (fragranceId, stage, position). Stages TOP, HEART, BASE. |
| `fragrance_accords` | PK (fragranceId → fragrances, accordId → accords), unique (fragranceId, position). |
| `variants` | id, fragranceId → fragrances, globally unique uppercase sku, concentration, sizeMl, unitPrice, archivedAt?. Positive size and price within API bounds. Unique active (fragranceId, concentration, sizeMl). SKU and parent immutable. |

Include createdAt on all sortable entities and join rows that use chronological pagination. Index fragrances by (status, brandId, id) and active variants by (fragranceId, unitPrice, id). A public fragrance is PUBLISHED with a live brand and at least one active variant. Publishing requires complete note stages, accords, moods, occasions, live collection membership and a live SKU. Prevent edits or archival that break these invariants until dependents are unpublished or reassigned. DRAFT and ARCHIVED are private. Preserve historical references with restrictive FKs. Replace membership sets atomically and cascade only owned join rows on safe removal.

For the local demo, read the small catalog in a repeatable-read transaction. Project public fields on the server, then use literal case-insensitive substring matching on name and maker. Evaluate all variant filters against a single active SKU and compute the minimum price from eligible variants. Move filtering and paging into parameterized database queries before expanding beyond demo volumes. Serialize catalog edits with a transaction-scoped advisory lock and lock each adjusted inventory row. Store geometry, glass colors and labels locally. The [Phase 5 product images](#phase-5-checks) replace the original CSS bottle illustrations.

### Shopping, receipts and stock

| Tables | Fields and invariants |
|---|---|
| `carts` | id, userId? → user, guestDigest?, expiresAt?. Exactly one owner, unique non-null userId and digest. Only guests expire. Index guest expiry. |
| `cart_items` | PK (cartId → carts, variantId → variants), quantity 1–10. Cascade on cart removal. |
| `wishlist_items` | PK (userId → user, fragranceId → fragrances), createdAt. Index (userId, createdAt, fragranceId). |
| `inventory` | variantId PK → variants, onHand ≥ 0, lowStockThreshold ≥ 0. Create at zero with threshold 5 in the variant transaction. |
| `stock_movements` | id, variantId → inventory, signed nonzero delta, balanceAfter ≥ 0, cause, reason, actorId → user, orderItemId? → order_items, createdAt. Unique (orderItemId, cause) for SALE or REVERSAL. Index (variantId, createdAt, id). |
| `orders` | id, customerId → user, attemptKey, requestHash, status, currency PHP, subtotal, discount, shipping, total, shippingAddress JSONB, couponId? → coupons and couponCode? as a pair, trackingRef?, createdAt. Unique (customerId, attemptKey). Check nonnegative amounts, discount ≤ subtotal and total = subtotal − discount + shipping. |
| `order_items` | id, orderId → orders, variantId → variants, snapshot brandName, fragranceName, sku, concentration, sizeMl, unitPrice, quantity and lineTotal. Unique (orderId, variantId), quantity 1–10, lineTotal = unitPrice × quantity. |
| `payments` | id, unique orderId → orders, provider SIMULATED, amount, status, refundedAt?. Amount equals quoted total even on declined attempts. Method is nullable for legacy simulations. Payment id is the simulated reference. Revenue uses collectedAt and refunds. |
| `order_events` | id, orderId → orders, actorId → user, sequence, status, trackingRef?, createdAt. Unique (orderId, sequence). Append the first event and every accepted transition. |
| `reviews` | id, customerId → user, fragranceId → fragrances, rating 1–5, body?, longevity?, projection?, scentAccuracy?, orderItemId? → order_items, createdAt, status, moderatedBy? → user, moderatedAt?. Unique (customerId, fragranceId). Both moderation fields are null exactly while pending. Index (fragranceId, status, createdAt, id) and (status, createdAt, id). |
| `coupons` | id, unique uppercase code, percentOff 1–100, startsAt, endsAt, active, createdAt. Check startsAt < endsAt. Index orders by couponId. Store both ID and code or neither, with zero discount when absent. |

Index orders by (customerId, createdAt, id) and (status, createdAt, id), items by variantId, events by their unique sequence and users by (role, status, id). Index remaining high-use FKs. Preserve orders, events and ledgers. Store the validated address as an immutable snapshot. Never rebuild a receipt from current catalog rows.

## Consistency and business rules

**Guest cart.** First write issues an opaque random cookie. The database holds its digest with a fixed 30-day expiry. An absent or expired cookie reads as an empty cart. After customer authentication, explicitly merge under locks on the customer's cart then the guest cart. Combine by variant, cap at ten and report reductions. Keep stale lines labelled unavailable. Delete the consumed guest cart and clear the cookie after commit. Repeating with no valid guest cart returns the current customer cart. Expired guest rows may be removed on local maintenance. Serialize every cart edit on its parent, using a unique-owner upsert for creation.

### Cart edits

The [cart edit module](../src/features/commerce/cart-edits.ts) sends guest and customer edits in order within the current tab. This keeps [a new guest’s first two bottles in the same cart](adr/0004-cart-edits-before-sign-in.md) and prevents a late response from replacing a newer cart in the header.

Accept adds for different Variants in tap order. Show which bottle is waiting and prevent repeat adds for the same Variant while it waits or saves. Send one edit at a time across product pages, comparison and the cart. Compute each increment from the latest confirmed cart when the edit reaches the front. Use the existing [absolute quantity, removal and clear operations](API-Documentation.md#cart-wishlist-and-account). Update the shared cart from the confirmed response before sending the next edit.

An add keeps the Variant chosen at the tap. If Iris 30 ml is waiting, switching the comparison to 50 ml, removing Iris from the Shortlist or navigating within the store leaves the 30 ml add intact. Show pending edits and their outcomes in the shared cart even after the original control disappears. The shopper can remove a confirmed line there. Keep pending edits in memory only. A full reload reads the server cart and never resubmits an edit.

While an edit is pending, disable quantity changes, Remove and Clear cart until the cart is current. Other available bottles can join the queue during a normal save. Show pending bottles even when the first addition has yet to create a cart.

**Sign-in and checkout.** Wait for pending edits in this tab before submitting sign-in or registration, merging the guest cart or requesting a checkout quote. Keep new edits on hold through authentication and merge, including when navigating back to the shop. On sign-out or an account change in another tab, discard unsent edits and reload the current owner’s cart. Ignore late responses for the previous owner. Only the explicit [guest merge](API-Documentation.md#cart-wishlist-and-account) carries guest lines into a customer cart.

**Recovery.** Use the [validated response](#browser-requests) to distinguish a rejected edit from an unconfirmed one. Never automatically repeat the failed request.

| First edit | What happens to waiting edits |
|---|---|
| Confirmed stock or availability rejection | Explain which bottle was rejected, refresh the cart and continue independent edits only after a successful refresh. |
| Lost, malformed or otherwise unconfirmed result | Say which edit is unconfirmed and which edits were never sent. Drop the unsent edits and refresh the cart before accepting more. |
| Rate limit or failed refresh | Drop the unsent edits and identify them to the shopper. Honor `Retry-After` when present. Require a successful refresh before accepting more edits. |

After any failed edit, show the outcome and let the shopper decide how to continue. Never submit a waiting form automatically. Require review of a successfully refreshed cart before proceeding to checkout, even after another successful add or a sign-in return. Once writes have stopped, allow deliberate sign-in or registration even if the cart cannot reload. Keep the existing merge retry if the merge fails. A cached cart alone cannot confirm an edit.

**Check.** Use the [comparison journeys](../tests/e2e/comparison.spec.ts) and [cart recovery tests](../src/features/commerce/cart-edits.test.ts). Delay the first guest add on Compare and add a second bottle. Verify that the second request waits for the first cookie, the header counts both bottles and both lines survive a reload. Repeat as a customer with an existing quantity. A repeat tap on a pending bottle adds nothing.

Change the second size while it waits and visit the cart. Check the original size, pending status and disabled controls. Exercise each recovery path above. Try to sign in while the first response is delayed. Verify the actual sign-in request waits and both lines merge once. In a separate run, switch accounts in another tab during the wait and verify that no unsent edit reaches the new cart.

### Variant selection

The [catalog selector](../src/catalog/variants.ts) owns [Variant selection](../GLOSSARY.md#catalog) for shelves, the product page, Finder and related Fragrances. Order eligible Variants by ascending unit price, breaking ties by Variant ID. Callers own eligibility and Fragrance ranking. They must be able to use the selection without knowing how the incoming list was ordered.

| Shopping path | Eligible Variants and selection |
|---|---|
| Catalog, house and collection shelves (HN-02) | Apply all filters to the same active Variant. The From price and price sort use the cheapest match. Link to the cheapest in-stock match, or the cheapest match if all are sold out. Never widen filters. Omit the Fragrance when nothing matches. |
| Product page (HN-03) | Honor an explicit active SKU for this Fragrance even when sold out. With no SKU, select the cheapest available Variant, falling back to the cheapest active one. |
| Finder (HN-04) | Choose the cheapest in-stock Variant within budget. Its price is the result’s From price. Omit the Fragrance if none qualify. |
| Related Fragrances (HN-17) | Choose the cheapest in-stock Variant before ranking the Fragrance. Omit candidates without stock. |
| [Comparison](#phase-12-checks) (HN-22) | Preserve the chosen SKU per fragrance, including sold-out choices. The picker on the comparison page uses the product default for a newly chosen fragrance. |

**Stale bottle links.** Only an absent SKU requests the default. If a supplied SKU no longer identifies an active Variant of this public Fragrance, explain that the linked bottle is unavailable and [ask for a new choice](adr/0003-stale-bottle-links.md). Leave the selection empty, even with one remaining size. Keep the Fragrance, current options, reviews and wishlist available. Preserve the need to choose when paging through reviews or signing in to save or review. Return to the selected SKU after sign-in, or use `?sku=` for an unavailable selection. Never expose archived bottle details or enable Add to cart for a substitute.

After an explicit choice, use the same selected Variant for the URL, price, availability, size shown in the viewer and cart action. A sold-out selection still blocks purchase. If the Fragrance itself is no longer public, retain the existing 404.

Include the selected SKU in shelf, Finder and recommendation links using `/fragrances/{slug}?sku={sku}`. Keep shelf selection details internal and preserve the [public Card fields](API-Documentation.md#catalog-and-discovery). Show both prices when the linked bottle costs more than the minimum. At equal prices show the price once. The wishlist still saves a Fragrance.

**Selection checks.** With a sold-out 30 ml bottle at ₱1,900 and an available 50 ml bottle at ₱2,900, the shelf shows both prices and links to 50 ml. A 30 ml filter opens the sold-out size. A ₱2,000 Finder budget excludes this Fragrance. Reverse two equally priced, stocked Variants and verify that the same lower ID wins in every default selection.

### Fragrance ranking

**[Finder](../src/catalog/finder.ts).** Rank visible fragrances after [Variant selection](#variant-selection). Award 3 points for family, 2 each for mood and occasion and 1 for exact intensity. Missing or indifferent answers add zero. Sort by score descending, qualifying unit price ascending and fragrance ID ascending. Return at most three with matched dimensions. For zero scores explain that price and availability determined the choice. Budget is a hard ceiling on unit price. No profile or purchase history is needed.

**Product recommendations (HN-17).** Use the public products in the detail page's catalog snapshot. Skip the current fragrance and apply [Variant selection](#variant-selection) before scoring candidates. Award 3 points per distinct shared note ID across all stages, 2 per shared accord ID, 3 for the same family and 1 for matching intensity. Use Finder's score, price and ID ordering.

Reserve the highest-ranked NOX companion for HEMERA and vice versa. ETERNAL alone can get one of each. Use public collection slugs. A fragrance in both HEMERA and NOX has no opposite and appears only as a similar scent. Fill remaining slots with matches sharing a note, accord or family, excluding reserved companions. Show similar scents first, then companions, up to three total. Explain the first shared note, otherwise a shared accord or family. A companion with no overlap shows its family and intensity. Render links on the server from public data. There is no separate request or saved profile.

### Checkout and fulfillment

**Quote.** Validate the current cart, quantities, publication and stock. Compute line totals and subtotal and add 15000 centavos shipping. A quote has no side effects and reserves no stock.

**Coupons (HN-15).** An operator enters Manila times and the client sends UTC. Lock the operator and coupon for edits. Validate the merged schedule under lock. Only the percentage, dates and enabled flag can change. Apply at most one code, without a usage cap. Subtract floor(subtotal × percentOff / 100) using integer arithmetic and leave delivery unchanged. See the [wire contract](API-Documentation.md#coupons).

Use one schedule rule for the admin label and quote eligibility. The Enabled filter follows the operator's switch. Only a [live coupon](../GLOSSARY.md#checkout) qualifies. Compare the label and quote outcome at the same instant in tests.

| Operator setting | Server time | Admin label | Eligible |
|---|---|---|---|
| Off | Any | Paused | No |
| On | Before the start | Scheduled | No |
| On | At or after the start and before the end | Live | Yes |
| On | At or after the end | Expired | No |

Use one server instant for the whole admin list. Evaluate the rule again for each quote. For a new placement, resolve the code under a shared row lock after locking stock and check the clock after acquiring that lock. For a code ending at 10:00 Manila time, a 09:59 quote can include the discount, but a new placement checked at 10:00 must reject it. A replay of an earlier committed order still returns its recorded discount.

Reject unavailable codes with INVALID_COUPON and changed totals with QUOTE_CHANGED. Include a non-null code in the canonical attempt hash. Omit null codes from the digest to replay earlier orders. Approved and declined receipts retain the code, foreign key and amounts. Read receipt details directly from the order, including after edits and refunds.

**Checkout recovery (HN-08, HN-09).** The checkout form keeps the [checkout attempt in memory](adr/0001-checkout-recovery.md) for the same signed-in customer. While the outcome is uncertain, keep the original key, address, expected quote and simulation choice together and prevent edits. A lost response, unreadable success or server failure leaves the attempt unresolved. Offer “Retry same order” and order history.

A 429 can arrive before the server looks up a committed order. Preserve the attempt, announce the wait and disable retry for the `Retry-After` interval in seconds. When it expires, enable manual retry with the same key and unchanged body. Never submit automatically. A repeated 429 starts a new wait. Clear private state on sign-out or identity change. After reload, direct the customer to order history first, including when the cart is empty.

On sign-in, registration or sign-out, notify other open store tabs through `BroadcastChannel` when available. The signal carries no customer details. Receiving tabs reload to clear stale private data. Before submitting or retrying, checkout also checks the current profile against the customer who opened the form. Server authorization and ownership checks remain mandatory on every placement.

**Placement.** Use a single [READ COMMITTED transaction](https://www.postgresql.org/docs/19/transaction-iso.html) with [row locks](https://www.postgresql.org/docs/19/explicit-locking.html). Never perform external I/O inside it.

1. Authorize the active customer. Validate and hash the canonical placement body with normalized address and sorted quoted lines. Serialize attempts for this customer by locking their user row and rechecking status. Look up (customerId, attemptKey) **before** reading the cart. An identical retry returns the existing receipt. Reject a different hash with 409.
2. Lock the customer cart, read its items, then lock relevant brands, fragrances, variants and inventory in that table order, ascending ID within each table. Lock any coupon last. Recheck parent relationships after locking. Use the same relative order in competing edits. If a parent or variant is unavailable return ITEM_UNAVAILABLE, and if quantity exceeds stock return OUT_OF_STOCK. Retry a deadlock or serialization failure a bounded number of times with the same key.
3. Rebuild the quote under lock. Reject missing stock, unpublished items or any mismatch of identities, quantities, unit prices, discounts or totals. On conflicts roll back, keep the cart and require a fresh quote.
4. Insert order, snapshot items, payment and first event. DECLINE commits PAYMENT_FAILED with FAILED payment and leaves cart and stock untouched. APPROVE commits CONFIRMED (legacy PAID) with UNPAID for COD and PAID for digital only after each guarded decrement (`onHand ≥ quantity`) affects exactly one row, a SALE movement is recorded per line and the cart items are cleared.
5. Roll back every write on unexpected failure. Publish the response only after commit. Replays return the same order identity in its current state. A fresh attempt after a decline needs a new key.

**Fulfillment.** Lock actor, order, payment and sorted stock. Check expected status and [permitted transitions](API-Documentation.md#checkout-and-orders). Collect COD atomically on delivery. Record tracking at shipment and retain through failure and return. Reverse cancellation once before shipment. Inspect failed deliveries on warehouse receipt. Only resellable units return to stock. DELIVERED remains immutable during after-sales cases.

**Verified reviews (HN-14).** The delivered receipt links to a public product. Resolve the current slug through the same public projection under the catalog edit lock when submitting. Lock and recheck the author, then join their DELIVERED orders through order items and the immutable variant parent. Any size qualifies. The unique pair prevents a second submission even after rejection. Insert the author, fragrance, rating, qualifying receipt item and optional comment, longevity, projection and scent accuracy scores. The database assigns PENDING and timestamps. Verify the restricted column grant when changing this insert.

Only APPROVED rows contribute to the public page and its count and average. Use the same repeatable-read snapshot, round in PostgreSQL and return null for the empty mean. Paginate newest first, preserving the chosen SKU. Private history filters by session customer. Moderation requires an active administrator, updates status, operator and time together, and logs identifiers and decision only. An operator can correct an earlier decision. The latest decision determines visibility. Preserve the original review, order items and stock throughout.

### Private order and review history

Require an explicit, authorized viewer in each module. Establish the viewer from the active session and the requested operation before applying filters. Use the same access rules for pages, direct calls and HTTP requests. Carry the viewer through to the data read. An omitted customer ID must never select the admin view.

| Read | Scope and visible fields |
|---|---|
| Customer orders | Restrict lists, receipts, placement responses and replays to the session customer. Return 404 for a different customer's receipt. |
| Admin orders | Retain the admin fields, including `customerId`, even when filtering to one buyer. Apply this view to recent orders and fulfillment responses too. |
| My reviews | Return only the customer's submissions and their current status. Omit customer and moderator identifiers and moderation times. |
| Admin reviews | Include moderation details. A status filter narrows the queue without changing the viewer. |

Within each module, apply identical ownership and filter conditions to rows and pagination totals. Keep public approved reviews and ratings separate. Verify with two customers and an admin, including a filtered admin order list, an inaccessible receipt and a corrected moderation decision. See the [permission matrix](Security-Guidelines.md#permission-matrix) and [review representations](API-Documentation.md#verified-reviews).

### Stock movements

One inventory module owns the balance update and matching [stock movement](../GLOSSARY.md#inventory) for each SKU. Use the [caller's transaction](adr/0002-stock-movements.md) throughout. The caller retains authorization, workflow checks, lock order and the decision to commit or roll back. The inventory module records the actor, cause, reason, quantity change and resulting balance together. A failed movement must roll back the balance change and the enclosing operation.

| Cause | Required behavior |
|---|---|
| `ADJUSTMENT` | Lock the row, require a reason and expected balance, and reject a stale expectation or negative result with `STALE_STOCK`. Use this path for opening stock. |
| `SALE` | Deduct the purchased quantity once per accepted order item. Preserve the guarded update and `OUT_OF_STOCK` rejection. A decline or replay creates no movement. |
| `REVERSAL` | Restore the quantity once per cancelled order item, even for an archived variant. Commit the status event and stock restoration with a refund of collected funds or a void for unpaid COD. |
| `RETURN` | Restore inspected resale units once per inspection line. Keep damaged and missing units out of stock. |

Keep order item references on sales, reversals and inspected returns. Lock inventory rows in ascending variant ID order and take the coupon lock last during placement. Use database-checked arithmetic and reject overflow. A SKU's balance equals the sum of its deltas. Low stock includes zero at or below threshold.

Verify a receipt of two bottles, a sale of one, archival and cancellation. The balances must be 2 → 1 → 2. A second cancellation leaves both the balance and history unchanged. Also check stale adjustments and rollback after the first deduction of a multi-item sale.

### Sales reporting

Both the lifetime dashboard and [bounded analytics](API-Documentation.md#sales-reports) for HN-16 call the same order repository aggregate. Join the unique payment per order. Count attempts once. Group refunds per payment before joining. Sum positive retained collections including remaining shipping, and count those orders once. Read no customer fields. A subsequent refund changes the original period's totals.

The overview uses `/admin?from=YYYY-MM-DD&to=YYYY-MM-DD`. Use Manila midnight (UTC+08:00 for the demo) through midnight following the last day. Validate the interval in the service and filter `orders.created_at` with inclusive lower and exclusive upper bounds. Invalid input must never silently show lifetime totals. Leave recent orders and low stock unfiltered. Compute paid share for display only when order count is positive.

## 3D delivery

Render the wordmark, poster, shopping links and story sections in HTML first. When WebGL is available, lazy-load a single client-only R3F canvas per active view. [Storefront motion](#storefront-motion) controls automatic movement. A shopper can request manual inspection in every mode. The agent owns asset creation, lighting, integration and validation. Document the provenance and usage rights of every added asset.

- Start with a rounded rotational glass profile with a thick foot, inset tinted liquid, collar, brushed antique-gold cap and separate minimal label. Model the visible interfaces with spacing to avoid coplanar surfaces. Use physical materials, a small local environment map, soft key and rim lights and a contact shadow. Prefer one convincing highlight to multiple expensive transparency passes.
- Generate geometry in Three.js or use original, rights-cleared AI-generated GLB/glTF when silhouette detail warrants it. Check scale, pivots, normals, texture color space, external references and compressed size. Reuse meshes, materials and textures. No mandatory Blender, manual modeling or paid services.
- Map normalized ScrollTrigger progress to dawn (0), HEMERA (0.25), ETERNAL (0.5), NOX (0.8) and discovery (1). Interpolate camera pose, bottle rotation, background and environment intensity continuously, reversible on upward scroll. Drive mutable scene values without per-frame React state. Motion owns interface transitions only.
- Use demand rendering with invalidation on changes, pause offscreen, cap pixel ratio at 1.5 initially and reduce to 1 on slower hardware. Reduce transmission cost, texture detail and shadow work before switching to the poster. Release owned GPU resources, observers and timelines on unmount. Respect live motion preference changes and lost context.
- Measure cold compressed model, texture and environment transfers together against 3 MB. Record viewport, device, browser and frame times for repeatable 10-second scroll passes in a local production build. Target 60 FPS desktop and ≥30 FPS on Iris Xe at 1366×768. Test portrait cropping, no WebGL, slow loading, context loss, keyboard skip and reduced motion.

### Bottle readiness and fallback

The [3D display module](../src/scene/view.tsx) owns the graphics check, loading, first usable frame and failure for both views. Keep the matching still visible until the [renderer](../src/scene/bottle-view.tsx) reports the first completed draw of the model through `scene.onAfterRender`. On a load error or graphics loss, retire that renderer and ignore its late callbacks. The two views decide how to present the result.

| View | While loading | On graphics loss |
|---|---|---|
| Homepage | Follow the current chapter with stills until the foreground is ready. | End the bottle morph and show the still for the current chapter without resetting scroll. Chapter changes keep working in both directions. The independent 2D landscape can continue only when the mode allows it, the page and scene are visible, and scenery is unpaused. |
| Product viewer | Keep the selected Variant’s still until the renderer is ready and any entrance has finished or been interrupted. | Keep the selected size and image, announce that 3D is unavailable and hide unusable inspection controls. Escape and Close return focus to the opener. Keep price, stock and buying controls tied to the same Variant. |

Use the same fallback if graphics are unavailable from the start. Keep the still for the current viewer opening or homepage visit. Restored graphics, scrolling, resize and preference changes must not restart a failed renderer. Allow a new attempt when the shopper closes and reopens the viewer or revisits or reloads the homepage. Recheck the current motion setting each time. A shopper who chose Reduced can still request manual inspection.

Test both orders of completion for entrance and readiness. Simulate loss at each homepage handoff with scenery running and paused, then scroll backwards. In portrait, verify the still remains visible above the incoming heading at both midpoints. Check the product viewer during entry, manual inspection and close. A late completion must never hide a still or reopen a closed dialog. Restore graphics and verify that only a fresh opening or visit retries.

## Local workflow

Agents edit files directly and run local project commands in the terminal. VS Code and pgAdmin 4 remain optional for review and inspection.

Use Node.js 26 on PATH or put the official [Windows x64 node.exe](https://nodejs.org/dist/v26.15.1/win-x64/node.exe) in `.local/tools/node-v26.15.1-win-x64/` before running the workspace script. The script checks the portable binary against the pinned [release checksum](https://nodejs.org/dist/v26.15.1/SHASUMS256.txt) and selects it for the current PowerShell session and its children. Run `node -v` and `pnpm.cmd exec node -v` from that shell to confirm both use version 26. Use a separate shell for projects that need a different Node version.

1. Work from the project root, currently `D:\Hemera_Nox`. Run [`.\scripts\local.ps1`](../scripts/local.ps1) in each new PowerShell session before using pnpm or opening a browser for testing. Use the existing pnpm installation and lockfile. On Windows use `pnpm.cmd` if PowerShell restricts script execution.
2. Run `pnpm db:local` to start or reuse the project database. If using [pgAdmin 4](https://www.pgadmin.org/docs/pgadmin4/latest/server_dialog.html), register `127.0.0.1:55432` with maintenance database `hemera_nox`, username `hn_runtime` and the password from `DATABASE_URL`. Keep connection details private.
3. Use the separate `hemera_nox_test` database and `hn_test` from `TEST_DATABASE_URL` for automated tests. Verify the target before any test writes. Leave all other PostgreSQL instances alone.
4. Generate a migration with `pnpm db:generate` only for unrecorded schema changes. Review new SQL and the Drizzle journal before `pnpm db:migrate`. Use `pnpm db:seed` to initialize fixtures. Never manually replay migrations. Start `pnpm dev` once port 3000 is available.

Check free space with `Get-PSDrive C,D` before heavy operations. Below 5 GB free on C, verify `node -p "require('node:os').tmpdir()"` points into this project's `.local\tmp`. The PowerShell helper sets process and child environment variables only. It shares [workspace settings](../scripts/local.mjs) with the build and test runners. Playwright creates disposable Chrome profiles under `.local/tmp`. Tool caches use `.local/cache`, Playwright results use `.local/test-results` and reports go under `.local/reports`. Keep manual browser profiles separate from your personal Chrome profile. Never clear the whole `.local` folder.

Check each exit status before continuing. Open [the local store](http://localhost:3000). Register a fictional customer or use the generated credentials in the ignored `.local/seed.env` to access `/admin`. Keep the seed file private. Phase 1 provides identity, account settings and a static original bottle illustration. Phase 2 adds the catalog and inventory. The machine-readable REST reference is at `/api/v1/openapi.json`.

The helper initializes a dedicated loopback cluster at `127.0.0.1:55432` under ignored `.local/postgres`, separate from the system service on 5432. It writes `.env.local` once. Set `PG_BIN` to the directory containing the PostgreSQL tools if installed outside the standard Windows location. After restarting Windows, run `pnpm db:local`. After closing the app, `pnpm db:stop` stops only this cluster. Protect `.local` and `.env.local` as credentials. Never copy them to Git or a shared location.

For a manually provisioned local installation, provide `DATABASE_URL` for `hn_runtime`, `MIGRATION_DATABASE_URL` for the owner of `hemera_nox`, and `TEST_DATABASE_URL` for a separate owner of `hemera_nox_test`. Use loopback PostgreSQL URLs without query parameters. The migration script grants runtime permissions for identity, catalog, inventory and shopping operations. Receipts, events and stock movements have no runtime delete grant. Set `BETTER_AUTH_URL=http://localhost:3000` and a unique `BETTER_AUTH_SECRET`. Supply admin credentials as seed-only environment variables. Do not run the cluster helper against existing custom configuration.

### Checks and visual reports

Run one command at a time on this 8 GB machine. Vitest and Playwright default to one worker each. Integration and browser tests require the project cluster. The [runner](../scripts/integration.mjs) rejects the development URL. Before migrations the [migration helper](../scripts/migrate.mjs) verifies the test database name and port in both the loopback URL and the connected PostgreSQL server. Keep port 3100 free for Playwright and installed Chrome. Only synthetic test accounts belong in the test database.

Full browser runs and visual reports run three Playwright groups in sequence. Commerce, operations and the remaining tests each get a fresh server on port 3100 so they have independent request limits. Any group failure fails the run. The runner writes results under `.local/test-results/` in `commerce`, `operations` and `other`. It merges visual reports into one local HTML report. Filtered runs use a single server.

| Command | When to use it |
|---|---|
| `pnpm check` | Run lint, type checking and unit tests in sequence. The first failure stops the check. |
| `pnpm check:full` | Run `check`, PostgreSQL integration tests, a production build and the full Playwright suite against that build. |
| `pnpm test request.test.ts` | Target unit tests under `src`. |
| `pnpm test:integration commerce.test.ts` | Target one PostgreSQL test file. Omit the filter for all integration tests. |
| `pnpm test:e2e commerce.spec.ts` | Target a browser journey file. Use the [prebuilt option](#phase-3-checks) when the development server is running. Append `--list` to see the selection. |
| `pnpm test:visual` | Build and run discovery, comparison and commerce journeys with screenshots and horizontal overflow checks at 360, 768 and 1440 CSS pixels. |

The [pre-commit hook](../.githooks/pre-commit) runs `pnpm check` on the working tree, including unstaged changes. In a fresh clone, inspect `git config --show-origin --get core.hooksPath` and existing hooks before enabling it with `git config --local core.hooksPath .githooks`. Leave any existing custom hook setup intact. Use `git hook run pre-commit` to verify it without committing.

Open the printed `.local/reports/visual-*/index.html` locally. Select a test and expand **Screenshots**. Each run gets a new directory. Keep the report and its data folder together and private.

- **Discovery and inspection.** Compare the three chapters, both particle streams and the lighting change in each direction. Check the cap view and the 30 ml still after graphics loss. Use viewport captures for sticky scenes and the modal so the framing matches the shopper's view.
- **Commerce.** Compare catalog pricing, fragrance recommendations, discounted checkout, retry after throttling, unconfirmed inventory adjustments, coupon schedules, reviews, moderation and sales reports. Keep all these cases in the visual run when [separating commerce tests](#independent-commerce-tests).
- **Contrast.** Run `pnpm test:e2e discovery.spec.ts --grep legible` for a focused check. With scenery paused, the test samples the rendered background at the center of visible navigation, the incoming Eternal heading, story paragraphs and chapter links with their text hidden. Each sample must reach 4.5:1 against its text color. Inspect the rest of the text and intermediate frames manually, including at [200% zoom](PRD.md#quality-bar).

### Subsequent setup conventions

Preserve the root AGENTS.md, the shared development pool and a single Drizzle migration history. Compare the auth schema against the pinned Better Auth configuration on upgrades. Keep Docker optional and use the [local security rules](Security-Guidelines.md). Use synthetic fixtures and normal password hashing for every seeded account.

### Local database startup

The helper checks the project data directory with `pg_ctl status`, starts a stopped cluster when the port is clear and waits for `pg_isready` before SQL setup. On Windows, `pg_ctl` starts in a hidden console shared by the server and its workers. Multiple PostgreSQL processes are expected. Use `pnpm db:stop` for shutdown. Closing individual worker windows can interrupt active connections.

If startup fails, check the newest timestamps in `.local/postgres.log`. Keep the complete exception code if a process crashed. Redact SQL, credentials and personal data before sharing an error. Preserve the data directory and `postmaster.pid`. Do not reset the cluster or rerun migrations to address a refused connection.

After startup succeeds, confirm that `hn_runtime` can connect to `hemera_nox`. A second `pnpm db:local` run should reuse the same server process. The unit suite simulates readiness checks. On Windows, the integration suite checks the running project workers for separate consoles.

### Phase 2 checks

1. Review the `drizzle` folder. If the catalog migration is missing, run `pnpm db:generate` once. Expect 11 new catalog and inventory tables. Review the new SQL and metadata together. Stop on unexpected rename prompts, drops or changes to identity tables.
2. With the project cluster running, apply pending migrations and seed the demo if needed. Seeding writes the fictional catalog in one transaction. Once a house exists, it preserves the catalog and all stock edits.
3. Inspect `hemera_nox` with a read-only query or pgAdmin 4. A fresh seed has three brands, three collections, six fragrances, twelve variants, twelve balances and nine opening movements. Use the app for all adjustments.
4. Run the checks under [Local workflow](#local-workflow) and start `pnpm dev` for manual inspection.
5. Check HN-02 and HN-03 at [the shop](http://localhost:3000/fragrances) with the original Salt Garden seed. With both sizes matching, expect “From ₱1,950.00” marked sold out and “50 ml · ₱3,050.00” available. Open the link and verify `SALT-GARDEN-50`. Filter to 30 ml alone and verify `SALT-GARDEN-30` with purchase disabled. Adding “In stock” must exclude Salt Garden. Share the URL and check that it restores the same results.
6. Check HN-11 in [Catalog studio](http://localhost:3000/admin/catalog) with a new draft, a unique variant and a stock adjustment. Verify the balance and matching history. Publish and then archive the fragrance. Verify visibility changes in the shop. No cart or checkout is required for these checks.

### Phase 3 checks

Use `pnpm db:migrate` to apply the reviewed `0002_commerce` migration and runtime grants. The migration adds seven tables and extends stock history. Preserve the existing catalog, balances and accounts. No reseeding is necessary.

1. For HN-06 and HN-07, add a size as a guest. Sign in through the cart and verify the merged quantity. Save a fragrance, revisit `/wishlist` and choose a size from its product page. Sign-out and sign-in perform full navigation to discard the previous identity's in-memory queries.
2. For HN-08 and HN-09, use fictional Philippine details on `/checkout`. Check that ₱150 delivery is included. Decline once, confirm the cart remains, then approve. Verify the two receipts at `/account/orders`. If the result is uncertain, retry on the same screen with the original key. After a reload, check order history first.
3. For HN-10 and HN-12, open `/admin` as the demo administrator in another browser profile. Verify revenue and low stock, find the customer and inspect orders. Process a paid order, ship with a fictional reference, then mark it delivered. On a separate unshipped paid order, confirm one refund, stock reversal and updated timeline. Suspend and reactivate only a disposable customer.
4. Run `pnpm test:integration` for concurrency and rollback checks and `pnpm test:e2e` for browser flows. Playwright uses port 3100 and the isolated test database. If the development server is running, build first with `pnpm build`, then set `$env:E2E_PREBUILT="1"` for the test command in PowerShell. This avoids a second Next.js dev server trying to acquire the same build lock. Rebuild after every source change when using this mode.

### Phase 4 checks

The homepage and Finder implement HN-01 and HN-04. Use the existing database and seed catalog. No migration or hosted service is required.

- **Scene.** `src/scene/panorama.tsx` keeps the art behind the server-rendered chapters. [ScrollTrigger](https://gsap.com/docs/v3/Plugins/ScrollTrigger/) maps scroll progress to the five light settings. `bottle-view.tsx` uses [on-demand rendering](https://r3f.docs.pmnd.rs/advanced/scaling-performance) with [Drei Environment](https://drei.docs.pmnd.rs/staging/environment) and a local reflection map. The initial canvas pixel ratio is at most 1.5 and drops to 1 under sustained slow rendering. See [Phase 11](#phase-11-checks) for the three-bottle sequence.
- **Provenance.** Original Hemera Nox assets created for this repository. `public/art/dawn.webp` and `midnight.webp` are original procedural landscapes generated with layered noise, silhouettes and water reflections. `flacon.webp` is a transparent still rendered from the project's Three.js model. Regenerate it when changing the silhouette, materials or label. The label uses the same local fonts as the site. No stock artwork, remote textures or downloaded models.
- **Dependencies.** Three.js and its types 0.187.0, React Three Fiber 9.8.1, Drei 10.7.9 and Motion 15.0.2 are MIT licensed. GSAP 3.15.1 uses its [standard license](https://gsap.com/standard-license/). Strict peer resolution was checked with React and React DOM 19.3.1. Motion handles the Finder question transitions.
- **Browser.** Scroll down to NOX and back to dawn. Verify the lighting reverses, the cap and label remain visible, and the shop links work before the canvas loads. Use Tab and Enter on Skip to discovery. Change the system motion setting during a visit and check that the poster replaces the canvas. Try the same journey with WebGL disabled.
- **Finder.** Choose evening, mysterious, amber and bold, then enter 5000 pesos. On the original seed, Amber Hour scores eight and the result links to its 30 ml SKU. A zero budget returns an empty list. Edit the limit and retry without losing the other selections. The Finder uses the same public catalog projection as the shop and stores no preference profile.

**Local measurement, 13 December 2026.** The production build in headless Chrome 158 on Intel Iris Xe at 1366 × 768, pixel ratio 1, submitted WebGL draws on 598 distinct animation frames over a 10.012-second linear scroll from dawn to discovery (59.7 per second). Median browser animation interval was 16.7 ms and the 95th percentile was 16.9 ms. After settling, the scene submitted no draws in 600 ms at rest. The test measured browser frame scheduling and WebGL submissions. Physical display presentation was outside the test. The three WebP bodies totaled 370,122 bytes on a cold load. Geometry and the environment are generated locally. This number excludes JavaScript and fonts.

### Phase 5 checks

- **Storefront.** On `/fragrances`, open Filters by keyboard, enter a price in pesos, apply, sort and reload. Verify the values persist and Reset removes them. Select a size on the product page and check price, SKU and availability. Test the cart count, wishlist heart, quantity and removal controls, account settings and simulated checkout.
- **Assets.** The twelve `imageKey` values select original 900 × 900 WebP stills under `public/art`. These are procedural studio renders created for this project with a local WebGL shader. The site adds the current maker and fragrance name over the glass. Reuse the images across catalog, product, wishlist and Finder results. Product pages load a live view only on request. The line icons in `src/components/icon.tsx` are original SVG paths. No external artwork or icon license is required.
- **Admin.** The navigation at `/admin` marks the active section and changes from a sidebar to a row on small screens. Pages still authorize every read on the server. Check the latest four orders and up to five active low-stock SKUs against the order and inventory screens. Open a SKU and check its movement history. Archived variants remain inspectable and are excluded from low-stock counts.
- **Shared controls.** Give icon-only controls an accessible name and a tooltip. Verify visible focus, responsive layout and reduced motion. Keep confirmations in text. Phase 5 uses the existing database and API with no migration.

### Phase 6 checks

- Open [Scalar](http://localhost:3000/docs) and send a request for fragrances. The renderer loads on demand on this page only. Inspect the browser network panel for same-origin requests, confirm the Better Auth menu opens and test Finder. The [Postman walkthrough](API-Documentation.md#postman-walkthrough) describes a separate write exercise. No schema migration is needed for this phase.
- Use `pnpm test` to validate OpenAPI 3.1.1, all 75 current v1 operations and the examples. Use `pnpm test:integration` to check denied access, request limits, session expiry, log redaction, last-unit sales, duplicate attempts, stale quotes, rollback and refunds. For the browser suite, use the [prebuilt option](#phase-3-checks) when developing on port 3000. Avoid running other browser or build workloads simultaneously on the 8 GB machine.
- A clean local PostgreSQL 19 rehearsal on a separate loopback cluster applied all migrations and seeded three houses, three collections, six fragrances and twelve variants, three with zero stock. The administrator was seeded and customer accounts were created through normal registration. On the disposable test database, Newman 6.2.3 ran all 43 requests and 80 assertions. No test receipts were written to the developer's store.
- On 13 December 2026 a production run in headless Chrome 158 on Iris Xe at 1366 × 768 recorded draws in 585 animation intervals over 10.0125 seconds (58.4 per second). The median and 95th percentile frame intervals were 16.7 and 16.9 ms. No draws occurred in 600 ms at rest after settling. The same three WebP files transferred 370,122 bytes. This measures browser submissions. Physical display presentation requires separate verification. Viewport checks use emulation.

### Phase 7 checks

1. Apply the additive `0003_reviews` migration and runtime grants with `pnpm db:migrate`. No reseed is needed. To roll back the app, leave the new table and enum in place to retain submissions.
2. After delivery, use **Review fragrance** on the receipt. Check keyboard selection, optional text, pending status and My reviews. A cancelled purchase alone must never qualify.
3. In a separate operator session, open **Reviews**. Approve the pending review. Check the public rating and text, reject it from the approved list and verify that both disappear. Inspect the [review API](API-Documentation.md#verified-reviews) and the [Postman walkthrough](API-Documentation.md#postman-walkthrough).
4. Run `pnpm test:integration commerce.test.ts` for simultaneous submissions and privacy, `pnpm test:visual` for responsive review screens and `pnpm check:full` before handoff.

### Phase 8 checks

1. Review and apply `0004_coupons` with `pnpm db:migrate`. Existing receipts have no code. No reseed is needed. Retain the additive columns and table on app rollback to preserve history.
2. In [Coupons](http://localhost:3000/admin/coupons), create a 10% code with the current time inside its schedule. In the buyer session, try an unknown code, then apply and remove the real one. Confirm the address survives and delivery stays at ₱150.
3. Pause a code after quoting and verify placement fails without consuming stock. Confirm a previously committed retry still returns its original discount. Verify customer and admin receipts, refunds and net dashboard revenue.
4. Run `pnpm test:integration commerce.test.ts`, `pnpm test:visual` and `pnpm check:full`. The [Postman walkthrough](API-Documentation.md#postman-walkthrough) uses a new code each run.

### Phase 9 checks

1. Open [Overview](http://localhost:3000/admin). Select a preset and reload a custom single-day range. Verify Manila midnight, no orders, an invalid end date and the reset to all time. No migration or new grant is needed.
2. Use `pnpm test:integration commerce.test.ts` to verify the effect of a refund on the original interval. Check the [Postman walkthrough](API-Documentation.md#postman-walkthrough), responsive report and `pnpm check:full`.

### Phase 10 checks

1. With the original seed, open [First Light](http://localhost:3000/fragrances/first-light). Salt Garden shares the fresh family. Its link should select the available 50 ml bottle at ₱3,050.00. The Reading Room shares cedar and offers an evening option.
2. Run `pnpm test:e2e commerce.spec.ts --grep "fragrance recommendations"` to check keyboard selection, the last sale and archiving. Use `pnpm test:visual` to inspect the section on a sold-out product. No migration or seed change is required.
3. Share a 30 ml link while 50 ml is also available. Sell out 30 ml and reopen the link. Confirm 30 ml remains selected with purchase disabled. Archive 30 ml and open the same link again. Verify the [stale link](#variant-selection) notice and choose 50 ml by keyboard. Check its price, viewer size and cart line. Open the bare Fragrance URL separately to verify the default.

### Phase 11 checks

- **Original artwork.** The [design registry](../src/scene/designs.ts) binds the approved image keys to the six original designs in the [PRD](PRD.md#phase-11--signature-bottles-and-navigation-hn-18-hn-19) and the [six additions](Portraits.md). The [bodies](../src/scene/model.ts), [caps](../src/scene/caps.ts), glass and liquid shaders, reflection map, wood grain and label textures were created procedurally for this project. The glass uses approximated reflections and edge shading. No external models, services or downloads are required.
- **Regeneration.** After local setup, run `node scripts/render-bottles.mjs` from the root when changing the designs. This deliberately replaces the twelve 900 × 900 WebP images and the First Light account poster (`flacon.webp`). A headless Chrome tab renders local Three.js modules with the same camera and studio lighting. Playwright intercepts all requests locally. Inspect all thirteen files before committing. Product stills overlay the current maker and name, and the live viewer paints them as text on the curved label.
- **Handoffs.** At dawn and HEMERA show First Light. Keep Amber Hour through discovery. In Simplified mode move to Rose Meridian over normalized light time 0.28–0.47 and Amber Hour over 0.53–0.77. Evaluate the eased arc and contact shadows from absolute progress. In portrait lift this arc above the incoming paragraph. Full mode uses the [particle stream](#phase-116-checks). With reduced motion or unavailable WebGL, use discrete chapter stills. The homepage is editorial. Collection links always lead to the current public catalog.
- **Inspection.** Open the native dialog by mouse, keyboard or touch. Mount one demand-rendered canvas on request. Drag horizontally or use the rotation slider, inspect the cap, zoom and reset. The size reference is 50 ml. Scale the linear dimensions by the cube root of the volume ratio, bounded between 0.74 and 1.05 for framing. This provides a visual comparison of sizes. Test Escape, focus return, 30 and 50 ml selection and simulated context loss. Closing releases the scene.
- **Navigation.** A 440 ms decorative eclipse follows pathname changes between home, shop, fragrance, Finder, brand, collection, comparison, wishlist and cart pages. Motion rotates the emblem. The overlay cannot intercept input or delay navigation. Account, checkout, admin, same-path queries and anchors bypass it. Turn it off in the footer and reload. Verify reduced motion suppresses it even with a saved preference. The standard loading status remains available.
- **Regression.** Run `pnpm test designs.test.ts`, `pnpm test:e2e discovery.spec.ts` and `pnpm test:e2e commerce.spec.ts --grep "3D product view"` in sequence. Inspect the two handoffs in both directions, all twelve silhouettes and recovery when graphics fail.

**Local measurement, 14 December 2026.** In the production build, headless Chrome 158 on Intel Iris Xe at 1366 × 768 and device pixel ratio 1 submitted WebGL draws on 595 distinct animation frames over a 10.0124-second linear scroll (59.4 per second). The median browser frame interval was 16.7 ms and the 95th percentile was 16.9 ms. No further draws occurred during 600 ms at rest. The test counted frames with draw submissions. Physical display presentation was outside the test. The three transparent WebP bottles and two landscapes transferred 448,078 encoded bytes on a cold load, excluding scripts and fonts.

### Phase 11.5 checks

- **Landscape.** [Panorama](../src/scene/panorama.tsx) still drives lighting from absolute scroll position. [Landscape](../src/scene/landscape.ts) adds a transparent 2D canvas over the local landscape artwork. Clouds, haze, crossed waves, silhouettes, petals and lights are original procedural drawings. Keep one WebGL context for the foreground. The foreground redraws on demand for scroll and periodic highlights. The scenery targets 30 Hz in Full and 15 Hz in Simplified. Cap its backing width at 1600 pixels. Freeze the clock when paused, hidden or offscreen. While paused, scrolling changes the scene at the same instant in the cycle.
- **Timing and sound.** The [chapter weights and event clock](../src/scene/designs.ts) blend daylight, twilight and night. Start events at 0, 6, 14 and 21 seconds of each 30-second cycle. Change the flight direction and splash location with the cycle. The speaker creates [local Web Audio](../src/scene/ambience.ts) from filtered noise and oscillators. Use the chapter weights for water, wind, bird and night sounds. Suspend when hidden, close on mute or departure and never persist audio activation.
- **Product entrance.** [ProductView](../src/features/catalog/product-view.tsx) measures the still and studio, aligns them and animates into the dialog over 500 ms. Wait for both that movement and renderer readiness before blending the still into the live model. The camera, glint and fragrance-specific light settle over 850 ms. Input transfers control immediately. Use the measured return path on close and restore focus. Keep the still on graphics failure. Simplified and Reduced modes bypass the automatic camera and dialog movement.
- **Preferences.** Follow [storefront motion](#storefront-motion). Reduced skips homepage WebGL. Test resize, Escape during entry, hidden tabs, the scenery pause button and both morph midpoints with the Phase 11 checks.
- **Twilight contrast.** The sky blends continuously. HEMERA keeps dark type and ETERNAL brings its own shaded background and light type into view. Switch header text and its backdrop together. Check the [responsive report](#checks-and-visual-reports) with the chapter links over water and both sides of the header color change.

**Local measurement, 14 December 2026.** With Full motion, the production build in headless Chrome 158 on Intel Iris Xe at 1366 × 768 and DPR 1 submitted foreground WebGL draws on 588 frames in a 10.001-second scroll (58.8 per second). The median animation interval was 16.7 ms and the 95th percentile was 18.5 ms. This measures draw submissions. Background animation runs on its own clock and the bottle can catch a highlight while idle. The same five art files totaled 448,078 encoded bytes, excluding script and font transfers. In headless Chrome, verify an audio signal after activation, suspension and a frozen background on simulated visibility loss, then resumption and context closure on mute.

### Phase 11.6 checks

- **Materials.** [HN-21](PRD.md#phase-116--bottle-transformations-hn-21) uses the same local models and [studio](../src/scene/studio.ts) in the storefront, interactive viewer and [still renderer](../scripts/render-bottles.mjs). The [shaders](../src/scene/glass.ts) approximate absorption, highlights, the dip tube, a curved liquid surface and reflections in the foot. These are original real-time effects. The [reference clip](https://www.youtube.com/watch?v=JLecV58O4BQ) informed movement only. No footage or external assets ship with the store.
- **Full motion.** [Normalize](../src/scene/designs.ts) each light-time interval (0.25–0.50 and 0.50–0.80) separately. Hold the outgoing bottle through the first quarter. Keep the gold and silver streams at journey fractions 0.375 and 0.625, then slow the rebuild as the next heading rises. At 0.45 and 0.70 the shoulders should still be forming. By 0.48 and 0.73 the caps are complete. Keep Rose Meridian intact through 0.56, including the pearl and both rings. Dim the dial during the transformation, keep the bottle in the lower portrait frame and bring the next chapter into the upper space. Check the reflection and ripples as each base forms.
- **Reversibility.** Build each set of models and its [particles](../src/scene/particles.ts) together. The surface and particle shaders use the same function to decide where each fragment releases or lands. Use a radial cut for First Light, rising spiral seams then a diagonal cut for Rose Meridian, and a curved cut with a separate rising liquid level for Amber Hour. Keep the rings on distinct materials so each can turn independently. Pair high samples with low samples on the next model. Reversing scroll retraces the same paths.
- **Finishing motion.** The [particle module](../src/scene/particles.ts) coordinates the Full [bottle handoff](../GLOSSARY.md#storefront-motion). Pair each model’s glass and liquid with its particles at setup. The renderer schedules frames and draws the scene without looking up mesh names or writing material values each frame. Keep the product viewer, Simplified and Reduced motion independent of this finish.
- **Timing.** Wait for 80 ms of stillness after a partial bottle becomes whole. For 760 ms use one clock to sweep the studio light, tilt the liquid surface and fade 340 existing points. Scrolling, pause or hiding the scene cancels the effects together. The bottle stays whole throughout. The [landscape](../src/scene/landscape.ts) ties reflections, concentric ripples and starlight to scroll position.
- **Budget.** Use 14,500 points and 920 instanced fragments. Scale both down below 500 backing pixels (8,300 points) or on sustained slow frames (5,300 points). Skip the sampler outside Full mode.
- **Regression.** Run `pnpm test designs.test.ts` and `pnpm test:e2e discovery.spec.ts` sequentially. Check the start and end of the finish in both directions. Pause midway and verify that the flecks disappear, the liquid settles and the light stops sweeping in the same frame. The browser test samples the actual foreground alpha during both transitions. Inspect the responsive captures of breakup, travel and assembly. Also verify that the Simplified arc, reduced motion, keyboard navigation and fallback after graphics loss still work.

**Local measurement, 16 December 2026.** The [Full renderer](../src/scene/bottle-view.tsx) starts compiling hidden bottle and particle materials on its first frame. In headless Chrome 159 on Intel Iris Xe at 1366 × 768, DPR 1, the first 10.012-second scroll through the production homepage submitted WebGL draws in 557 distinct frames (55.6 per second). Browser frame intervals were 16.7 ms at the median and 33.3 ms at the 95th percentile. The longest interval was 83 ms. A second pass reached 60.0 submissions per second with a 16.9 ms 95th percentile. The three bottle stills and two landscapes totaled 496,162 encoded bytes, excluding scripts and fonts. These are browser submissions and emulated viewports. Physical display and phone performance need separate measurement.

### Phase 12 checks

- **Selection.** The [comparison module](../src/features/catalog/comparison-model.ts) owns the [Shortlist](../GLOSSARY.md#catalog), shared notes and suggested bottle. The tray, buttons and comparison page use the same decisions. Keep up to three distinct Fragrances in the shopper’s order. A new size of an existing Fragrance updates its slot. A fourth Fragrance requires the shopper to choose a slot to replace. Cancelling preserves all three picks.
- **Storage.** The [shortlist store](../src/features/catalog/shortlist.ts) reads and writes only the public Fragrance ID, selected SKU, display name and approved image key in this tab’s session storage. Apply the same selection rules to restored picks. Invalid storage yields an empty list. Storage failure leaves in-memory navigation usable. The comparison tray appears on catalog, house, collection, product and Finder pages.
- **Artwork.** Match each catalog portrait to its approved bottle key, including Finder results, the wishlist and product stills. The original [leaf shadows](../public/art/morning.svg) and [petal orbits](../public/art/meridian.svg) sit behind the daylight and twilight bottles. Reuse the local coast art for Salt Garden and Amber Hour. The Studio Sombra scenes use CSS light and shadow. Check the narrowest cards for clearance between controls, labels and caps.
- **Catalog.** The public `/compare` page reads a [comparison catalog](../src/server/modules/commerce/shopping.ts) in one read-only snapshot. The small demo catalog supports instant swaps. Include only storefront products, active variants, approved review aggregates and the active customer's own saved flags. Reconcile each pick by ID and SKU. Use the existing purchase controls, with no new REST operation or database table.
- **Unavailable choices.** An absent Fragrance still counts toward the three slots. Show an unavailable slot until the shopper removes or replaces it. Exclude it from profiles, shared notes and ranking. For a public Fragrance, keep a sold-out SKU selected. A retired SKU requires a fresh size choice under the [stale link rule](adr/0003-stale-bottle-links.md). Neither can be added to the cart.
- **Profiles.** Count each note ID once per public Fragrance across all stages, even if the selected size is sold out or retired. Preserve each stage for display. The intensity bars show the catalog’s three levels. The pyramid shows the order in which notes unfold, without implying percentages.
- **Suggestion.** Show the guide for two or more public Fragrances, even if only one selected bottle is in stock. With one public Fragrance, show its full profile alone. Use [Finder ranking](#fragrance-ranking) only on the exact selected, in-stock Variants. Never substitute another size. Occasion and mood each contribute two points independently. One match qualifies. Break ties by selected price then Fragrance ID. Show no suggestion for a zero score and never persist these answers.
- **Example.** With the [sample catalog](../scripts/seed-catalog.ts), choose Work and Calm. First Light 30 ml (₱2,450) matches Work and beats Salt Garden 50 ml (₱3,050), which matches Calm. Change First Light to 50 ml (₱3,550) and Salt Garden wins on price. Add Rose Meridian 30 ml (₱3,100) and it wins on both preferences.
- **Verification.** Exercise [HN-22](PRD.md#phase-12--fragrance-comparison-hn-22) with `pnpm test:e2e comparison.spec.ts`. Inspect the responsive tray, comparison columns and scent profiles in the visual report. Verify an explicit swap, sign-in return, [ordered cart edits](#cart-edits), customer-only saves, a missing Fragrance in a full Shortlist, blocked storage and reduced motion.

## Phase 13 operations

See [staff and return contracts](API-Documentation.md#operator-profiles-and-returns), [media setup](Media.md), [procedural portraits](Portraits.md) and [security](Security-Guidelines.md#phase-13-permissions-and-history). The release uses one additive operations migration with reviewed payment and unambiguous review backfills plus session triggers, followed by six bottle enum additions. Run the local environment script first. Stop older clients before migrating. Use `pnpm db:migrate`, then `pnpm db:seed` for the trusted baseline. The seed refuses promotion of a customer. Leave historical rows intact on rollback, disable writes, preserve media and use a forward repair before resuming. Old clients cannot interpret the new states.

Use `scripts/media-tools.ps1` for project-local media tools. With the local development cluster running, `pnpm db:demo` explicitly loads the presentation data. The command checks the local owner and runtime, stages random credentials under ignored `.local/demo.json`, and commits the linked records, stock movements and manifest atomically. Use the first two sign-ins there for Operations and Catalog. Keep the file and existing seed credentials private. Reuse the same file for retries. Missing credentials for an existing manifest need recovery from the original local copy. The command leaves manual edits and the original saleable stock intact. Demonstration sales count in reports. Existing records can make totals larger than fixture counts.

Lock the account on writes. Order access first scopes a receipt to its owner or an authorized operator. Return claims reserve specific purchased ordinals once under the order lock. Match retries before rechecking the delivery deadline. Derive per-unit discount shares from immutable unit prices using largest fractional remainders with variant and ordinal tie breaks. Only the last credit includes shipping. Authorized damaged units can settle. Missing units require an independent decision. Keep events and settlement links on zero-value portions without issuing a payment. Revision checks, the order lock and one movement per inspection line protect overlapping returns. Staff changes serialize under a separate advisory lock, recheck the last active Super and invalidate sessions. Login and explicit logout triggers distinguish successful sign-outs from session revocation.

## Verification and release gates

| Layer | Evidence |
|---|---|
| Vitest unit | Finder weights, budget ties, scent ranking, day and evening pairings, money bounds, coupon rounding and time boundaries, state transitions, schemas and actor policies |
| Vitest + isolated PostgreSQL | Fresh migrations, unique constraints, session expiry and revocation, cart merge twice, cross-customer isolation, stale quote, decline, adjustment races and cancellation twice |
| Concurrent integration | Two independent connections buy one remaining SKU. Assert one paid receipt, one conflict, zero balance and one SALE. Repeat same key concurrently and after lost response. Inject failure after first decrement in a multiline purchase and prove rollback. |
| Contract | Validate OpenAPI, request and response examples, error mapping, anonymous/role matrix and route inventory. Compare actual HTTP results and OpenAPI independently against the written contract. Check a missing checkout key (400), both creation locations (201), identical replay (200 without Location) and changed payload (409). Exercise Postman with synthetic data. |
| Browser requests | Check a 422 with field errors and an allowed empty 204. For a malformed 201 after a stock adjustment, verify no success message or automatic resubmission and require refresh before another adjustment. |
| Checkout recovery | Drop a committed 201, return 429 with Retry-After on retry, then allow a manual replay. Verify no request during the wait or at expiry, identical keys and bodies, a 200 with the original order ID, and one SALE for a single bottle. Separately reload after losing the 201 and reach the receipt through order history. |
| Playwright | Product journeys HN-01–22, 3D inspection, reversible handoffs, twilight contrast, transition preferences, comparison and recommendation links, sales filters, coupon editing and checkout, verified reviews and moderation, guest-to-customer merge, denied admin access, shipment history, mobile, keyboard, reduced motion and unavailable WebGL |
| Manual and build | Run lint, strict type checks and production build. Inspect contrast, focus, frame timing, asset budget, reflection quality and dashboard reconciliation. Record observed limitations. |

Protect the test database by checking its exact local identity and rejecting the development URL before teardown. No deployment or hosted infrastructure is part of this plan.

### Independent commerce tests

Keep one complete browser checkout journey. Give review moderation (HN-14) and sales reporting (HN-16) separate, named cases in both Vitest and Playwright. Each must run alone, including when a stock race or an earlier browser step fails. Preserve the [visual report](#checks-and-visual-reports) coverage when moving those checks.

Use the [shop fixture](../tests/e2e/shop.ts) for browser sessions. It owns each test's records and closes the shared connection pool after the worker finishes. Keep [comparison](../tests/e2e/comparison.spec.ts) in the second browser group so its requests leave the checkout and admin group's rate limit available for those journeys.

Run these commands one at a time after [local setup](#local-workflow). Use the [prebuilt option](#phase-3-checks) for Playwright if the development server is running.

| Case | PostgreSQL | Browser |
|---|---|---|
| Review moderation | `pnpm test:integration commerce.test.ts -t moderation` | `pnpm test:e2e commerce.spec.ts --grep moderation` |
| Sales reporting | `pnpm test:integration commerce.test.ts -t sales` | `pnpm test:e2e commerce.spec.ts --grep sales` |

The [shared fixture](../tests/commerce-fixture.ts) verifies the isolated database before writes, owns its synthetic records and cleans up only those records in foreign key order, even on failure. Create orders through normal checkout and fulfillment, including actual transitions through shipment to delivery for a review. The extra setup time buys realistic payment, stock and event histories. Keep the behavior under test visible in each case.

Both runners give one scenario ownership of all its Fragrances, buyers and guest carts. Track each as setup proceeds so a partial setup can also be cleaned up. Clean up the scenario in one transaction. Remove dependent rows across the whole set before their owners, including shared note links, saves, cart lines, stock movements and Order items. Keep foreign keys active.

**Cleanup check.** Give Iris some of Pearl’s notes. Have the same buyer save Iris and purchase both Fragrances in one paid Order. Interrupt the case after the save and again in a separate run after payment. Verify that teardown removes all scenario records in each case and leaves an unrelated buyer’s cart intact.

Start each variant at zero. Receive positive opening stock and make later setup changes through the normal [adjustment workflow](#stock-movements). A sold-out variant that starts at zero needs no movement. Check sales and reversals by order item and cause, then reconcile the whole history including adjustments. For rollback, compare the balance and history with their values immediately before the interrupted sale.

Sales reports count all buyers, so unique customer IDs alone cannot isolate totals. For date-specific totals, find an empty span of Manila calendar days covering the selected period and adjacent days. Skip occupied dates without moving or deleting other receipts. In the isolated test database only, set creation times by the exact order IDs created by this case. Keep checkout, payment and refund outcomes intact. For lifetime totals, compare with the baseline before setup.

Place one order at Manila midnight and another at the next midnight. The first day's report includes only the first order. Verify a later refund changes paid revenue in the original period. Check leap-day conversion separately so the sales cases never depend on a particular February being empty.

Verify that filtering by `moderation` and by `sales` selects the intended cases in each runner. Run each case independently and then run the full suite sequentially. Preserve the existing concurrency, rollback and replay checks.
