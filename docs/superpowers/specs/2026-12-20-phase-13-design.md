# Phase 13 · Presentation readiness and store operations

**Hemera Nox · Fragrance Beyond Time.**

20 December 2026 · Design for review · Implementation requires a separate go-ahead

## Purpose and status

Demonstrate an English-language Philippine fragrance store in which the buyer, operator and sales report tell the same story. A presenter should be able to buy a new fragrance, follow its delivery, publish a verified rating and trace a partial refund back to the receipt, inventory and responsible administrators.

The scope, six bottle concepts and foundation-first approach are agreed. This document describes future behavior. The current [PRD](../../PRD.md), [Architecture](../../Architecture.md), [REST contract](../../API-Documentation.md) and [security guidelines](../../Security-Guidelines.md) still describe the running store. Approving this design does not authorize implementation.

## Approaches

| Approach | Advantage | Trade-off |
| --- | --- | --- |
| A · Foundation first, selected | Establish permissions, durable history and transaction rules before building the journeys and generating sample records. The presentation exercises the same rules as the store. | Visual changes arrive later. |
| B · Presentation first | Rehearse with bottles and populated screens sooner. | Records, permissions and totals would need revisiting as payment and return rules change. |

Work in dependency order. Establish access and history first, then payments, fulfillment, after-sales and reporting. Extend reviews and the catalog before populating the demonstration. Verify the whole journey last. Keep one Next.js app, one local project PostgreSQL cluster and the existing visual system. No production deployment, real payments, carrier calls, external account connections, paid services or new house.

## Decisions proposed for approval

These details fill gaps in the agreed scope and can be adjusted during review.

- Attribute sales to the original order period, as today. Deduct successful refunds. Refund delivery exactly once when the entire order has been returned. Partial returns keep the delivery charge.
- Treat a seven-day return window as 168 hours from delivery. Give buyers seven days from a rejection or a disputed quantity decision to appeal. Operations makes the initial decision and a different Super Admin decides the appeal.
- Refund the verified quantity received, including damaged units. Let buyers challenge missing quantities without delaying the undisputed amount.
- Keep verified reviews eligible after a delivered purchase is returned. Moderate star-only ratings like written reviews. Show a generated masked alias without exposing the account name. Use one helpful vote per signed-in customer per other buyer’s review.
- Offer 30 ml and 50 ml for each new scent. Preserve the three existing homepage chapters. Add the new designs to catalog and product experiences.
- The initial review breakdown totaled 85. Use the later agreed total of 90 by adding five approved reviews.
- Load fictional records through an explicit local demo operation. Include them in store totals and label their provenance in administration. Preserve existing records and stock edits.

## Access and activity history

Keep CUSTOMER and ADMIN as the account boundary. Assign a server-owned administrator permission profile to each admin. The existing seeded administrator becomes Super Admin. Add one Operations Admin and one Catalog Admin. Never infer elevated access from an email, public registration or an unknown profile.

| Capability | Super | Operations | Catalog |
| --- | --- | --- | --- |
| Dashboard aggregates, low stock and inventory adjustments | Yes | Yes | Yes |
| Customer records, suspension, fulfillment and review moderation | Yes | Yes | No |
| Catalog, prices, availability and coupons | Yes | No | Yes |
| Inspect returns and process authorized refunds | Yes | Yes | No |
| Initial return decisions | Oversight | Yes | No |
| Resolve escalated disputes and manage administrator access | Yes | No | No |
| View and export activity | All | Own | Own |

Show each administrator their name, permission profile, status and last successful login. Super Admin can review administrator profiles, change assignments and suspend or restore access. Protect the last active Super Admin even under concurrent writes. Serialize access changes and recheck authority. Revoke affected sessions on suspension or reassignment. Public sign-up and customer management cannot grant admin access.

Match navigation, page reads, actions, REST operations, aggregates, CSV exports and direct media access to server permissions. Catalog can see sales totals without recent customer orders. Operations can identify stock without acquiring catalog editing rights. Apply the same checks after role changes and on direct URLs.

**Activity Log** records successful administrator sign-ins and sign-outs, access changes, catalog and price edits, inventory movements, order transitions, moderation, coupon changes, returns, inspections, refunds and disputes. Include actor ID, administrator display name in the authorized view, role at the time, action, target ID, time, source and allowlisted before/after values where meaningful. Record each successful change once, including corrections. Separate demonstration events from operator actions. Do not invent past actions for existing accounts.

Commit business events with their mutation. Keep history append-only with no runtime update or delete permission. Record required reasons for suspensions, manual adjustments, rejections and refunds. Keep explanations in protected business records and only safe reason categories or references in audit events. Exclude private bodies, credentials, addresses, media, coupon codes and free text from logs. Support search, administrator, category, action and inclusive Manila date filters. Apply the same access, filters and safe fields to CSV, escape cells and prevent spreadsheet formula execution.

## Checkout, fulfillment and reporting

Keep the Philippine shipping form, mobile validation, itemized server quote, coupon review, ₱150 shipping and immutable receipt. Clearly mark every payment experience as simulated. Show merchant, chosen method, total in PHP and a method-specific confirmation before submission. Keep decline available for rehearsal.

| Method | Local experience |
| --- | --- |
| Cash on delivery | Confirm the amount due. Record UNPAID on acceptance. Confirm cash collection with delivery. |
| GCash, Maya (formerly PayMaya) | Simulate wallet confirmation and return to the store with a result. Use a nonfunctional scan illustration for desktop and an approval step on mobile. |
| MariBank, UnionBank, BDO, BPI | Select a bank, review the merchant and amount in a simulated QR Ph merchant payment, then confirm success or decline. No manual verification queue. |

Follow the [GCash payment journey](https://help.gcash.com/hc/en-us/articles/900006144666-How-to-pay-online-with-GCash), [Maya wallet flow](https://developers.maya.ph/reference/one-time-payment-using-maya-wallet) and [BSP merchant participant list](https://www.bsp.gov.ph/PaymentAndSettlement/QR%20Ph%20P2M%20Participants.pdf) when reviewing formats. Keep the interface in Hemera Nox branding. Never request card data, bank or wallet credentials, PINs, OTPs or real payment references. No functional payment QR, redirect, third-party request or money transfer.

Separate fulfillment from payment. Show method, unique demo reference, timestamp, amount paid or due and refund history on both authorized receipt views. Keep the provider simulated. Preserve old receipts, event histories, original amounts and request replays. Identify legacy simulated payments without inventing a bank.

| Event | Fulfillment and stock | Money |
| --- | --- | --- |
| Digital approval or COD acceptance | Confirm order, deduct stock once, clear cart | Digital PAID or COD UNPAID |
| Digital decline | Record PAYMENT_FAILED, keep cart and stock | FAILED, no revenue |
| Processing and dispatch | Confirmed → processing → shipped with tracking | No change |
| Delivery | Mark delivered once | Collect COD in the same transaction, leave prepaid unchanged |
| Pre-shipment cancellation | Cancel and restore stock once | Refund prepaid in full or void unpaid COD |
| Refusal or failed delivery | Shipped → delivery failed → returned to warehouse. Inspect before restoring resellable units. | Void unpaid COD. Refund prepaid once on warehouse receipt. |

Keep actor-scoped idempotency, server-side recalculation, ordered locks and replay before cart lookup. Bind the method and simulation outcome to a new attempt. Reuse the original key and body on uncertain retries. Changing method or deliberately retrying a decline requires a fresh attempt. No double sale, stock reversal, collection or refund on retries. Preserve the last-unit race and rollback guarantees.

The checkout form always requires a method. Preserve the previous v1 request shape and digest for clients that omit the method. A matching replay returns its original receipt. A fresh methodless request keeps the existing generic simulated approval or decline. Never infer COD or a named provider. A changed method under a committed key is a conflict.

Keep all attempts in the order count. Sum collected amounts less completed refunds, including remaining delivery charges. Count orders with a positive retained payment in paid count and share. A partially refunded receipt contributes only the remainder. Uncollected COD, failed, voided and fully refunded payments contribute zero revenue. Keep UTC persistence, inclusive Manila date filters and the existing creation-date basis. Label the report so the presenter can explain why a later refund changes an earlier period.

## Returns and disputes

From a delivered receipt the owner selects line items, quantities, reason and explanation, with optional private photos. Validate ownership, delivery time and remaining quantities under lock. Reserve requested units against overlapping requests. Keep approved or returned units unavailable for a second claim. A timely request may finish after the submission window.

1. Operations reviews the request and approves or rejects with a recorded decision. Require a reason for rejection.
2. Hold rejected quantities for 168 hours after the decision notice and through any timely appeal. The buyer can appeal the decision once. A different Super Admin records a reasoned final decision. An overturned rejection resumes the approved path. Release the hold upon expiry or final denial without reopening the original return window or permitting a repeat claim for the same units. Never let an administrator decide their own appeal, even after a role change.
3. For approved returns the buyer supplies a simulated tracking reference. Record shipment, warehouse receipt and inspection separately. Record quantities accepted for resale and held back as damaged. Only inspected resellable units increase available stock. Damage does not automatically deny an approved refund.
4. Record a reason and issue the simulated refund against the original payment. Link a unique reference, actor, time, quantities and amount to the case. Show PARTIALLY_REFUNDED or REFUNDED alongside the unchanged receipt and a dated timeline for both parties. Handle collected COD refunds locally without payout details.

**Quantity differences.** Operations records actual receipt against each approved line. Refund the verified units, including damaged ones. Record missing units with a reason and notify the buyer in the case timeline. The buyer has the same single appeal and 168-hour deadline for this separate decision. Keep missing units reserved until resolution. Super Admin may confirm a shortfall or authorize a documented credit for the lost units. Never restock missing items. Count credited units toward the full-order shipping refund. An expired or denied shortfall claim closes without further payment.

Support full and partial returns, including one of several identical units. Use integer centavos. Allocate the original coupon discount proportionally across purchased units, floor shares and distribute leftover centavos by largest fractional remainder, breaking ties by stable receipt line and unit order. Reuse those allocations across requests. Never recalculate from current prices or coupon eligibility. Cap aggregate refunds at the collected amount and movements at inspected quantities. Guard each step against stale state and duplicate submission.

**Example.** Two ₱1,600 bottles with a 10% coupon and ₱150 shipping cost ₱3,030. Refunding one returns ₱1,440 and leaves ₱1,590 in revenue. Returning the other refunds ₱1,590 including shipping. The original receipt remains ₱3,030.

**Zero-value merchandise.** A 100% merchandise coupon leaves ₱150 collected for delivery. A partial return records inspection, any stock movement and a zero amount on the case. Close that portion without a payment transaction or status change. Only the final qualifying return refunds ₱150.

## Ratings, reviews and attachments

Keep one verified submission per customer and fragrance across sizes. Require a delivered purchase and one to five stars. Allow empty comments, optional longevity, projection and scent accuracy feedback, up to five photos and one video of at most 15 seconds. Show purchased size and concentration from a qualifying receipt. Let the buyer select a qualifying variant if multiple were delivered. Keep rating, comment, feedback and media in the same moderation decision.

Show pending, approved and rejected in My reviews and the operator queue. Only approved content, media and ratings appear publicly. Reversing approval removes them together. Display a masked alias, verified purchase, Manila date and time, stars and any supplied content. Keep average, count, distribution and Compare consistent. Omit empty comment space and zero-star averages. Support newest, highest, lowest and most helpful sorting with stable pagination. Allow a helpful vote to be removed. Reject duplicate or self votes and votes on hidden reviews.

Store attachments locally outside public assets. Validate purpose, ownership, count, decoded format, size, dimensions and duration server-side. Limit resource use, remove location metadata and reject unsafe or malformed uploads. Serve public review media only while approved. Return evidence stays separate and accessible solely to the buyer and authorized case staff. Block direct file access, private caching and cross-purpose reuse. Handle failed submissions and unreferenced files without deleting linked evidence. Provide keyboard controls, accessible labels and no autoplay.

Keep existing text reviews unchanged. For older submissions without a receipt link, show a purchase size only when the qualifying variant can be identified unambiguously. New text is optional and still subject to the existing content limits when supplied.

## Approved visual directions

Preserve Celestial Luxury, Cormorant Garamond, DM Sans and the original six bottles. The accepted illustrations establish direction for future original geometry. Each row lists top, heart and base notes in order.

| House | Fragrance and collection | Silhouette and cap | Notes |
| --- | --- | --- | --- |
| Hemera Nox | Solar Veil · HEMERA | Honey pear shape, pleated gold fan and amber bead | Dalandan, neroli, white musk |
| Hemera Nox | Iris Halo · ETERNAL | Ribbed lilac glass, stepped shoulders and silver halo enclosing a four-point star | Pear, iris, cashmere wood |
| Hemera Nox | Midnight Oud · NOX | Tapered sapphire facets and a cut blue stopper with a gold star | Black pepper, elemi, oud |
| Isla Clara | Pomelo Cove · HEMERA | Round coral glass, ivory shell and pearl | Pink pomelo, gumamela, white musk |
| Isla Clara | Palm Rain · ETERNAL | Curved green waist and folded jade leaf with a gold vein | Green mango, bamboo leaf, vetiver |
| Studio Sombra | Vinyl Smoke · NOX | Broad bevelled garnet glass, stacked lacquer discs and brass ring | Black cherry, suede, smoked oak |

Use distinct allowlisted art keys, house labels, background compositions and matching local stills. Keep SKU selection consistent on shelves, Finder, wishlist, comparison, recommendations and detail. Follow the [3D workflow](../../Architecture.md#3d-delivery) for provenance, lighting, size, controls, graphics loss, motion preferences and measured performance. Preserve the existing homepage transformations.

## Demonstration data

| Addition | Acceptance |
| --- | --- |
| 35 fictional customers | 30 active, 5 suspended |
| 2 administrators | One Operations and one Catalog, three total on the baseline store |
| 6 fragrances | Twelve total on the baseline store, split 6 Hemera Nox, 3 Isla Clara and 3 Studio Sombra |
| 100 orders | Include digital success and decline, unpaid and collected COD, processing, shipment, delivery, cancellation, failed delivery, returns, partial refunds and disputes |
| 90 verified reviews | 75 approved, 10 pending, 5 rejected. Include stars alone, comments on every fragrance and moderated media examples. |
| 8 coupons | 5 enabled, 3 paused. Demonstrate live, scheduled and expired dates. |

Use stable fixture identities, normal password hashing and ignored local credentials. Build linked histories with coherent dates, delivered purchases, receipts, events, stock movements and actors. Supply dedicated demo stock before consumption. Preserve original sellable balances and sold-out examples. Do not reset the database, promote existing customers, overwrite edits or duplicate fixtures on reruns. Stop on collisions. Keep test setup independent and isolated in `hemera_nox_test`.

## Delivery boundaries and evidence

Keep HTTP in handlers, validation in strict DTOs, decisions and transactions in services and parameterized queries in repositories. Extend the existing payment, order, inventory and review histories with linked records for refunds, cases, evidence, votes and activity. Use additive migrations, backfills, constrained foreign keys, uniqueness, indexes and least-privilege grants. Preserve new records on rollback. Do not run an old client against incompatible states.

Retain the one-sale and one-cancellation-reversal protections. The current stock history allows one movement per order item and cause. Link each resale movement to its unique inspection line so that two partial returns of the same SKU can both restock without a duplicate. Keep shipment tracking on failed deliveries and warehouse returns. Preserve the existing PAID fulfillment value on historical orders and allow it to advance through the existing workflow.

Before shipping, reconcile changed roles, upload permissions, optional comments, payment methods and state transitions with the PRD, architecture, security rules, glossary, REST contract, operation registry, OpenAPI, Scalar, examples, Postman and consumers. Preserve origin checks and private ownership on all paths. Document compatibility for previous checkout requests and receipts.

Leave endpoint spelling, table names, file organization, upload format and byte limits, per-SKU prices, stock quantities and final artwork measurements to the implementation plan. Check compatibility and license before introducing any dependency.

### Acceptance rehearsal

- Place the example order, simulate a lost response, retry and verify one receipt and stock deduction. Deliver it, publish a star-only rating, return one unit and reconcile ₱1,590 against the ledger and activity log.
- Reject a claim, appeal under a different actor and verify inspection, limited restocking and one refund under concurrent retries. Demonstrate a refused COD order with no revenue or refund.
- Exercise the exact seven-day cutoffs, a missing unit, a 100% coupon, and two separate partial returns against one receipt line. Replay a legacy checkout and confirm changing the method fails under the same key.
- Try forbidden pages, direct requests, cross-account evidence, hidden review files, filtered CSV export and concurrent last-admin changes. Verify denial and private data boundaries.
- Load the fixture set twice and check counts, sales totals, coupon dates and untouched existing data. Review all twelve portraits, 3D controls and fallback at 360, 768 and 1440 pixels, 200% zoom, reduced motion and keyboard-only input.
- Follow the [release gates](../../Architecture.md#verification-and-release-gates) sequentially, including focused tests, full automated coverage, visual reports and documentation checks. These are future acceptance checks.
