# Hemera Nox

Hemera Nox sells its own fragrances alongside those of partner houses. Shoppers discover a scent, choose a bottle and place a simulated order.

## Language

### Storefront motion

**Motion preference**

The shopper’s choice of Full, Simplified or Reduced for the store. The separate Page transitions switch controls the eclipse between pages.

**Reduced motion**

The storefront experience without automatic movement. Shoppers can still rotate and inspect a bottle by hand.

**Bottle handoff**

The transition from one signature bottle to the next as the shopper scrolls between chapters on the homepage. In Full motion the arriving bottle comes together from the outgoing bottle’s fragments.

### Catalog

**Fragrance**

A scent from one house, shared across its sizes and concentrations. A wishlist saves the **Fragrance**.

**Variant**

A particular size and concentration of a **Fragrance**, with its own price, stock balance and unique SKU. A cart holds quantities of **Variants**.

**Matching variant**

An active **Variant** that satisfies all the shopper’s variant filters together. A sold-out bottle can match unless the shopper requires stock.

**From price**

The lowest price among a **Fragrance**’s **Matching variants**. Another matching bottle may be the only one in stock.

**Selected variant**

The particular **Variant** a shopper opens or chooses for a **Fragrance**. Its price can differ from the **From price**, and it can be sold out.

**Stale bottle link**

A link to a publicly listed **Fragrance** that specifies a **Variant** no longer offered for that scent. A sold-out **Variant** can still have a valid link.

**Shortlist**

Up to three distinct **Fragrances** a shopper has chosen to compare, each with its own **Selected variant**. A **Fragrance** can stay on the **Shortlist** when its chosen bottle sells out or retires.

**Shared note**

A note found in at least two distinct **Fragrances** in a comparison. It can appear at different stages in each scent.

### Inventory

**Stock movement**

One change to the quantity on hand for a **Variant**, with its cause, quantity change and resulting balance. An adjustment records a manual change, a sale deducts bottles for a paid **Order**, and a reversal returns those bottles on cancellation.

### Checkout

**Coupon**

A reusable code for a percentage discount on merchandise. A **Quote** can include one code and delivery stays at its full price.

**Enabled coupon**

A **Coupon** the operator has switched on, whether scheduled, live or expired. A switched-off coupon is paused.

**Live coupon**

An **Enabled coupon** whose start time has arrived and whose end time has not. Only a live coupon can discount a new **Order**.

**Quote**

The itemized quantities, prices, optional **Coupon** and discount, shipping and total for a customer’s current cart. A **Quote** reserves no stock.

**Checkout attempt**

One customer’s submission of a delivery address, accepted **Quote** and simulated payment choice. A retry to recover an uncertain result belongs to the same **Checkout attempt**.

**Order**

The customer’s recorded outcome of a **Checkout attempt**, including the original items, prices, delivery address and payment history. A simulated decline also produces an **Order**.

**Replay**

The return of the existing **Order** in its current state when a customer repeats an already recorded **Checkout attempt**.

**Decline**

A confirmed simulated payment failure that leaves the cart and stock unchanged. Trying again after a **Decline** is a new **Checkout attempt**.

## Phase 13 operations

- **Admin profile** grants Super, Operations or Catalog permissions within ADMIN. Activity records keep the profile at the event time.
- **Confirmed** means stock was deducted. A confirmed COD order still awaits collection. **Retained revenue** is collected money less completed refunds, attributed to the original order date.
- **Return case** records claims against numbered receipt units. Resellable and damaged units qualify for settlement. Missing units require an independent credit decision. Only resellable units return to stock.
- **Verified rating** is a moderated rating by a delivered buyer. The comment, attributes and media are optional.
