# Hemera Nox · Product requirements

**Fragrance Beyond Time.**

English-language, Philippines-only portfolio demo · Prices in Philippine pesos (PHP, ₱)

## Product promise

A shopper who knows the mood of an occasion but cannot name a perfume should be able to find a scent, understand the match and buy the right bottle. Hemera Nox is both a perfume house and a curator. Its signature line sits beside fragrances from fictional partner houses, with the maker clearly identified on every product. The journey from daylight to midnight gives shoppers a vocabulary for discovery. A direct shopping path stays available throughout.

Success in the local demo means a first-time visitor can explain a recommendation, a returning shopper can complete a simulated purchase and an operator can reconcile that purchase against inventory. Use the scenario checks below as evidence. No live conversion targets or tracking services are required.

## People and permissions

| Person | Need | Experience |
|---|---|---|
| Curious visitor | Find a first scent or gift | Browse, search, use Finder, choose a size and build a guest cart without registration |
| Returning shopper (`CUSTOMER`) | Reorder, compare and track | Sign in, recover a cart, save fragrances, manage name and password, check out, inspect own orders and review delivered fragrances |
| Store operator (`ADMIN`) | Keep the shop accurate | Manage catalog, prices, stock, customers, fulfillment and review moderation through a branded dashboard |

A visitor has no account role. Registration creates only a customer. Administrators use separate seeded accounts. Admins can browse the public store and use management screens, with shopping actions reserved for visitors and customers as specified in the [API contract](API-Documentation.md).

## Identity and experience

**Celestial Luxury** pairs quiet editorial typography with sculptural bottles. Use Cormorant Garamond for the wordmark and editorial headings, DM Sans for navigation, prices, descriptions, forms and dense tables. Provide serif and sans-serif fallbacks. Keep labels legible, lighting restrained and buying controls stable as the atmosphere changes.

| Token | Hex | Purpose |
|---|---|---|
| Daylight Ivory | `#F4EFE6` | Light backgrounds and light type on ink |
| Champagne Sand | `#DCC8A8` | Warm surfaces and separators |
| Antique Gold | `#BD9B61` | Cap, fine details, emphasis on ink |
| Twilight Mauve | `#988397` | Transition light and atmospheric accents |
| Moonlit Silver | `#AAB4C5` | Secondary type on ink and night reflections |
| Midnight Ink | `#191B2D` | Daytime text and nighttime surfaces |

Gold on ivory measures about 2.28:1, so keep it decorative. Ink on ivory measures about 14.83:1 and gold on ink about 6.49:1. Test all intermediate backgrounds, overlays, focus indicators and disabled states. Use opaque text backplates when lighting varies. The dashboard shares these tokens, typography and focus treatments with compact, readable tables.

| Collection | Editorial character | Example occasion |
|---|---|---|
| HEMERA | Bright, fresh, uplifting | An open-air morning |
| ETERNAL | Balanced and adaptable | A workday into dinner |
| NOX | Warm, deep, sophisticated | An evening gathering |

These are suggestions. A fragrance may belong to several collections, regardless of maker. No clock, gender or time-of-day restriction changes visibility or purchase rights.

## MVP requirements and acceptance

Each row describes an observable release check. Include loading, empty, recoverable error and success states for every data-driven screen.

| ID | Requirement | Acceptance evidence |
|---|---|---|
| HN-01 | A responsive homepage moves from sunrise through HEMERA, ETERNAL at twilight and NOX to a discovery invitation. | First Light gives way to Rose Meridian and then Amber Hour. Each handoff follows scrolling in both directions. Shop and Finder links work before 3D loads, with keyboard navigation and with graphics disabled. |
| HN-02 | Browse all fragrances, each house and each collection. Search name and maker, combine note, accord, family, intensity, concentration, size, price and availability filters, then sort and page. | A shared URL restores the results. All variant filters match one bottle. Open the cheapest available match. If it costs more than the “From” price, mark the cheaper bottle as sold out and show the available size and price alongside it. If all matches are sold out, open the cheapest match and show “Sold out”. Empty results provide a clear reset. Archived offerings disappear. |
| HN-03 | Show maker, story, notes by stage, accords, concentration, sizes, local imagery, PHP price and availability. | Selecting a bottle updates SKU, price and purchase state together. A linked sold-out size stays selected and cannot be added. A [stale bottle link](Architecture.md#variant-selection) explains that the bottle is unavailable and requires an explicit new choice before purchase. A link without a SKU uses the default. |
| HN-04 | Offer a five-question Finder covering occasion, mood, family, intensity and budget. | Show up to three distinct in-stock matches, a qualifying size, price and reasons for each. The same answers and catalog yield the same ranking. A low budget offers a retry without silently exceeding it. |
| HN-05 | Support registration, sign-in, sign-out and account settings. | A new customer can change their name and password. Signing out removes access to private pages. Customers cannot reach administrative data. |
| HN-06 | Support a persistent guest cart and a customer cart with editable variant quantities. | Two quick adds of different bottles in one tab [save in order](Architecture.md#cart-edits) and both survive reload after confirmation. Show waiting adds and prevent repeat taps on a pending bottle. On sign-in the cart merges once. Matching quantities combine up to the line limit and any reduction is shown. Stale stock is flagged for correction. A cart never reserves stock. |
| HN-07 | Save fragrances to a customer wishlist. | Saving twice yields one entry. Returning after sign-in restores the list. Moving to cart requires an available variant choice. |
| HN-08 | Show the shipping address, itemized quote and simulated approve or decline controls before purchase. | Require sign-in. A changed price requires review. Acceptance creates one confirmed order (COD is collected on delivery), deducts stock once and clears the cart. Decline records a failed attempt in history while preserving cart and stock. No card fields appear. |
| HN-09 | Provide order history, detail and a dated status timeline. | A buyer sees only their own orders. Renaming a perfume or changing its price leaves the receipt intact. Cancellation before shipment restores stock and refunds prepaid orders or voids unpaid COD once. |
| HN-10 | Provide a dashboard with paid revenue, order counts and low stock, plus customer search, details and suspension controls. | Metrics reconcile with sample orders. A suspended account loses private access. An operator can reactivate it without changing its role. |
| HN-11 | Manage brands, collections, fragrances, note and accord vocabulary, variants, prices and stock. | An operator can create a draft, attach metadata, add a unique SKU, receive stock, publish and archive it. Each inventory movement records a cause. Editing stock cannot make it negative. An unconfirmed adjustment requires a refresh before retrying. |
| HN-12 | Manage fulfillment and simulated tracking. | An operator can advance confirmed orders through processing, shipment with a tracking reference and delivery. Invalid transitions fail. Updates appear in the buyer's timeline. |
| HN-13 | Provide a reproducible local demo, documented API and automated coverage. | A clean database migrates and seeds with both roles, both kinds of house, all collections, overlapping membership, multiple sizes and sold-out stock. Scalar loads locally. The [test matrix](Architecture.md#verification-and-release-gates) passes. |

### End-to-end demonstrations

1. **Gift discovery.** A visitor skips the animation, selects a mood and budget, compares the Finder's reasons, opens a 50 ml option and adds it. After registration the same line appears once. An approved order appears in history.
2. **Returning buyer.** A shopper opens a saved fragrance on mobile, chooses a size and sees a price change at submission. They review the new quote, simulate a decline, then retry with a new attempt. Only the approval consumes stock.
3. **Store operations.** An operator receives two units, publishes the SKU and fulfills one order. They cancel a second paid order before shipping. The movement history reconciles to one unit. The first buyer sees shipment and delivery.
4. **Last bottle.** Two customers submit valid quotes for the last unit. One succeeds, the other gets a stock conflict and keeps their cart. Refreshing the successful response cannot create another order.
5. **Two quick adds.** A guest adds two different bottles from Compare and opens the cart while the first is saving. Both choices are visible. Quantity, Remove and Clear cart wait for confirmation. Sign-in waits for the writes, then both lines merge once. If a save fails, show what happened and let the shopper decide when to continue. Checkout requires review of the refreshed cart. The shopper can still sign in or register once writes stop, even if the cart cannot refresh.

## Local demo policy

The following are adjustable demo assumptions. They do not describe carrier, tax or payment-provider rules.

- Display `₱1,250.00` for 125000 centavos. Use PHP throughout, prices inclusive of any demo taxes, with no separate tax line. Charge flat shipping of ₱150.00 per approved purchase anywhere in the Philippines. A cancellation reverses the full amount.
- Collect recipient, Philippine mobile number, street, barangay, city or municipality, province or Metro Manila and four-digit postal code. Use fictional details. Record status events in UTC and display them in Asia/Manila.
- Use one warehouse and one active cart per customer. Limit each variant to ten units per cart. Only operators cancel orders, before shipment. Tracking is an internal timeline.
- Use fictional inventory and licensed or original local assets. Seed credentials stay local. Email delivery, password recovery, address books and real customers are outside this demonstration.

## Quality bar

| Area | Acceptance condition |
|---|---|
| Accessibility | Target [WCAG 2.2 AA](https://www.w3.org/TR/WCAG22/). Complete the purchase by keyboard, retain visible focus, announce validation and cart changes, and respect reduced motion. Never rely on hue alone. |
| Responsive layout | Check 360, 768 and 1440 CSS pixels, plus 200% zoom. No obscured controls or page-wide horizontal overflow. Wide tables can scroll inside labelled regions. |
| Performance | Keep initial compressed 3D assets at or below 3 MB. Target 60 FPS on capable desktops and 30 FPS on the integrated-GPU profile while scrolling. Degrade to a still if needed. Verify as described in Architecture. |
| Reliability | Lose an approval response, rate-limit the first retry and wait. Only a manual retry may resume the same attempt. Verify one order and one stock deduction. Separately reload after a lost response and check order history first. Compete for the last unit and test rollback. No double charge, negative stock or partial receipt. |
| Privacy | No card input, real delivery, personal data in logs or cross-account reads. Follow the [security baseline](Security-Guidelines.md). |

## Delivery sequence and scope boundary

1. Establish the local project, design tokens, migrations, fixtures, authentication and authorization.
2. Deliver the catalog, product pages, admin editing and inventory.
3. Connect the cart, wishlist, transactional checkout, order history and fulfillment. Add the operating dashboard and customer access controls.
4. Complete the day-to-night homepage and basic Fragrance Finder. Verify direct shopping, recommendations, keyboard navigation, reduced motion and the 3D budgets.
5. Refine the customer storefront, then the admin dashboard and shared visual details. Keep the first fragrances visible on a phone, use labelled icons for familiar actions and retain clear text for purchases, refunds and account access changes.
6. Finish the local interactive API reference and Postman flows. Review security, performance and every acceptance journey before MVP sign-off.

### Phase 7 · Verified reviews (HN-14)

- After delivery, a customer can follow a receipt link or return to the fragrance page, select one to five stars by keyboard and optionally submit a short written impression. Only one submission is allowed per fragrance across sizes and purchases.
- The buyer can track pending, approved and rejected reviews in My reviews. The dashboard opens the pending queue first and lets an operator approve, reject or correct a decision without editing the customer's words.
- Only approved reviews appear on public product pages. Show a count and a one-decimal average when populated. Keep the empty state free of a zero-star score. Never show customer or moderator identifiers in the public review.
- Verify the complete journey with a delivered purchase, a cancelled purchase, a duplicate attempt and a second account. Check that hiding an approved review removes its rating too.

### Phase 8 · Percentage coupons (HN-15)

- Operators can create a unique code, set an integer percentage (1–100), schedule a start and end in Manila time, pause or re-enable a code and filter by enabled status. Distinguish live, scheduled, expired and paused codes. Keep codes immutable.
- A signed-in buyer can apply or remove one code on the checkout screen without losing the address. Show the discount and final total before submission. A 10% code on ₱3,200.00 saves ₱320.00. Including ₱150.00 delivery, the buyer pays ₱3,030.00.
- Invalid codes and changed prices require correction or a fresh quote. Check eligibility again at placement. Keep receipt totals and discounts unchanged after edits. Test a lost response followed by a pause, a replay, a decline and a refund.
- Codes are reusable across orders. No stacking, usage caps, automatic application, delivery discounts or real payments.

### Phase 9 · Sales reporting (HN-16)

- In **Admin → Overview**, start with all time or choose today, the last 7 or 30 days including today, or a custom period. Both dates are inclusive in Manila. Keep the chosen dates in the URL. Show a correctable error for reversed, incomplete or invalid dates and ranges over 366 days.
- Report paid revenue, all orders, paid orders and the percentage still paid. A decline, a refund and one delivered ₱3,030 purchase give three orders, one paid and a 33.3% paid share. For no orders, show zero revenue and counts and leave the percentage undefined.
- Date filters affect sales only. Keep recent orders and current low-stock alerts accessible. Verify midnight boundaries and prevent visitors and customers from reading totals.

### Phase 10 · Fragrance recommendations (HN-17)

- On a fragrance page, including a sold-out one, show up to three distinct alternatives under **You may also like**. Explain a similar scent with a shared note, accord or family. Offer a daylight or evening companion when the collection has a counterpart. ETERNAL can inspire both.
- Each link shows the fragrance, maker, size, concentration and exact peso price. Opening it by touch or keyboard selects that in-stock SKU. Exclude the current fragrance, unpublished products and unavailable bottles. Hide the section when there are no matches.
- Use the fragrance on the page as the shopper's starting point. Guests get the same suggestions as signed-in customers. Keep Finder answers, account data and shopping history out of this ranking.

### Phase 11 · Signature bottles and navigation (HN-18, HN-19)

**HN-18.** Keep the maker and fragrance recognizable in every view. Each house has a distinct silhouette and label. Membership in several collections leaves a fragrance’s design unchanged.

| Maker | Fragrance | Bottle and cap |
|---|---|---|
| Hemera Nox | First Light | Tall champagne glass with a fluted gold sunrise |
| Hemera Nox | Rose Meridian | Blush oval, rose pearl and intertwined silver and gold orbits |
| Hemera Nox | Amber Hour | Wide amber glass with an obsidian dome and gold crescent |
| Isla Clara | Salt Garden | Sea glass, oval label and a frosted pebble |
| Studio Sombra | The Reading Room | Rectangular glass, walnut and an inset brass line |
| Studio Sombra | Velvet Eclipse | Violet facets with a black disc edged in gold |

Use the bottle’s art key for a consistent portrait across the shop, Finder, wishlist and product page. First Light catches morning light through leaves. Rose Meridian sits among petals and paired orbits at twilight. A gold crescent lights the water behind Amber Hour. Salt Garden looks out on a sea-green coast. Studio Sombra frames The Reading Room in walnut and Velvet Eclipse in violet folds. The botanical shadows and orbital artwork are original Hemera Nox vectors. The coastal scenes reuse the homepage landscapes. Check each silhouette, label and control at phone and desktop widths.

- On the homepage, pause between chapters and scroll backwards. Full mode follows the [Phase 11.6 transformation](#phase-116--bottle-transformations-hn-21). In Simplified mode both bottles are visible. Preserve the scene through a pause, reversal or rapid skip. Use discrete bottle stills for reduced motion or unavailable graphics. If 3D fails mid-scroll, keep the current chapter and let the independent 2D scenery follow the shopper’s motion and pause choices.
- On a product, change size, open **View in 3D**, rotate by touch, mouse or keyboard, zoom, inspect the cap and reset. Escape closes the viewer and returns focus. After graphics loss, show the selected size’s still, announce the fallback and hide unavailable 3D controls. Preserve the selection and buying controls.
- If graphics start unavailable or fail later, keep the still even if graphics return. Retry only on reopening the product viewer or revisiting or reloading the homepage. Pause and Reduced still apply to the independent scenery.

**HN-19.** Show a brief eclipse on storefront page changes. Retain instant controls for filtering, size changes, checkout and admin work. The footer’s **Page transitions** switch restores standard loading when off. Remember the choice in this browser when possible. Reduced motion takes precedence.

### Phase 11.5 · Living landscape and product entrance (HN-20)

- In **Full** mode, ripples and mist continue between scrolls. HEMERA has birds and warm pollen, ETERNAL has leaping fish, splashes and rose petals, and NOX has moving stars, fireflies and luminous water. Repeat wildlife or sky events every 5–10 seconds. Keep copy and purchase links clear. Pause scenery independently of scrolling. Ambient sound starts off on each visit and requires the speaker control.
- First Light dissolves into Rose Meridian, then into Amber Hour. Inspect the intermediate frames at narrow widths.
- In **View in 3D**, enlarge the selected photograph, reveal the matching model, then glide past a highlight before settling into manual control. Respond immediately to interaction. Close back into the photograph. Keep a useful image throughout slow loading and graphics failure.
- The footer’s **Motion** selector offers Full, Simplified and Reduced. Simplified uses gentle scenery and the earlier two-bottle handoff. Both lower-motion choices open the viewer directly. Reduced suppresses automatic motion and page transitions while preserving manual 3D. System reduced motion takes precedence. Remember motion locally when storage permits.
- With the device allowing motion, select Reduced in the footer and reload. Advance the Finder without a slide or fade. Hover over a shelf bottle and focus it by keyboard. The bottle stays still, the focus indicator stays visible and controls give immediate feedback. Manual rotation, zoom and cap inspection remain available.
- Open a bottle in Full mode and turn on system reduced motion during the entrance. Movement stops immediately. Turn system reduction off again. The viewer stays manual, preserving the chosen size, view and focus. Reopen to use the current preference.

### Phase 11.6 · Bottle transformations (HN-21)

- **Solar Bloom · HEMERA.** In Full motion a glint crosses the sun cap and warm light spreads across the water. Watch First Light open in golden rays, with translucent glass shards, heavier metal, floating drops and fine ivory label flecks.
- **Celestial Orbit · ETERNAL.** Two twisting strands wrap around Rose Meridian from the base up. The rings form in opposite directions and the pearl lights up last. As the pearl releases, the rings unwind. A diagonal wave carries the glass into silver and violet ribbons above concentric ripples.
- **Lunar Eclipse · NOX.** A spiral tightens into a curved sweep across the dark facets. Amber rises inside the forming glass. The gold crescent finishes the cap against a brief halo and brighter stars.
- Keep each stream continuous through its midpoint. When scrolling stops after a handoff, let the highlight pass, the last flecks fade and the liquid settle together in under a second. Resume scrolling to interrupt the finish. Pause scenery suppresses the timed finish.
- First Light turns champagne gold to blush. Rose Meridian curls into silver and violet before settling into amber. Dim the dial and reflect the arriving light on the water. Stop, reverse and skip across both transformations. The glass should still be forming as the heading rises alongside it. Finish the cap as the heading reaches the neck, then hold the whole bottle through the reading position. Keep the rebuilding cap in view and the controls readable on phones.
- Preserve all six silhouettes across live models and fallback images. Inspect the glass thickness, liquid surface, beveled metal, tube and printed label at normal and enlarged sizes. Keep the existing motion choices and graphics fallback.

### Phase 12 · Fragrance comparison (HN-22)

- Add up to three different fragrances from a shop, house or collection shelf, a product page or Finder results. Each choice starts with the bottle shown there. Picking a different size of the same fragrance updates its slot. With three selected, ask which to replace and let Escape cancel.
- Collapse or expand the tray, remove a bottle and follow **Compare**. The shortlist follows the shopper in this tab, including through sign-in when browser storage is available. On the comparison page, add, remove or swap fragrances independently.
- Compare the bottles side by side on phone and desktop. Show the maker, collection, family, intensity, accords, moods, occasions and approved review summary. Use **All notes**, **Shared** and **Unique** to explore the top, heart and base of each fragrance. A shared note appears in at least two different fragrances, even at different stages.
- Pick an occasion, a mood or both to see which selected bottle fits best and why. A match on either preference qualifies and matching both wins. Break ties by the chosen bottle’s price, then fragrance ID. If none fit, say so. A sold-out or retired size leaves the scent in the comparison but cannot win. Never substitute another size. Changing one bottle’s size updates its concentration, price, stock and eligibility.
- If a fragrance leaves the catalog, mark its slot unavailable until the shopper removes or replaces it. Keep the suggestion guide when at least two public fragrances remain. A single remaining fragrance shows its full profile alone.
- A guest can add a selected variant to the cart and sign in to save a fragrance. A customer can also save or remove a fragrance directly. If the shopper taps **Add to cart** for 30 ml and then switches to 50 ml while the add waits, the cart still gets 30 ml. Operators can compare without shopping. Check keyboard navigation, reduced motion, a full tray, a retired size, unavailable storage and the empty selection.

**Excluded** are production hosting, real payment or card handling, live shipping, paid API requirements, manual 3D modeling and native apps. No external service is needed to demonstrate the prepared store locally.

### Phase 13 · Presentation and operations (HN-23–28)

- **HN-23** Super protects access. Operations handles buyers, delivery and moderation. Catalog edits products and offers. Each sees authorized activity and CSV only. Deny stale sessions after changes and preserve an active Super under concurrent demotions.
- **HN-24** Select COD, GCash, Maya, MariBank, UnionBank, BDO or BPI. Review the merchant, PHP amount and local simulation. Confirm once across retries. Collect COD only on delivery. Inspect returned shipments before restoring sellable stock.
- **HN-25** Claim partial quantities within seven days of delivery. Operations decides. Appeal a denial or missing quantity once within seven days to an independent Super. Verify that a damaged bottle is refunded without adding stock. Reconcile the net balance against the original period.
- **HN-26** Publish only approved ratings, comments, feedback and media. Verify delivered size, masked name, helpful voting and rating distribution. Private return photos stay out of public reviews.
- **HN-27** Keep the three home chapters and six originals. Add six distinct [bottle designs](Portraits.md) across the existing houses, including matching stills and accessible size selection.
- **HN-28** An explicit [demo import](Architecture.md#phase-13-operations) adds 35 buyers, 2 operators, 6 fragrances, 100 orders, 90 verified reviews and 8 coupons. Repeating it preserves operator edits and inventory balances.

See the [agreed scenarios](superpowers/specs/2026-12-20-phase-13-design.md) and [operation contracts](API-Documentation.md#operator-profiles-and-returns).
