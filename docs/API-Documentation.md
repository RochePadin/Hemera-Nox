# Hemera Nox · REST API contract

Local origin `http://localhost:3000`. All endpoint tables below use relative paths under **`/api/v1`**, except the explicitly separate Better Auth table and Scalar page. The local store exposes 75 custom operations for identity, catalog, inventory, Finder, carts, wishlist, simulated checkout, orders, reporting, customer administration, reviews and coupons. Open the [interactive reference](http://localhost:3000/docs) or the [OpenAPI document](http://localhost:3000/api/v1/openapi.json). The [Postman walkthrough](#postman-walkthrough) exercises the store with fictional accounts. Phase 9 adds [date-range sales reports](#sales-reports).

## Transport, access and notation

| Access | Meaning |
|---|---|
| Public | Visitors and authenticated users. No private fields. |
| Shop | Guest cart via `hn_cart` or active CUSTOMER via Better Auth. ADMIN receives 403. |
| Customer | Active CUSTOMER session. Resolve the owner on the server. |
| Admin | Active ADMIN session with the [appropriate profile](#operator-profiles-and-returns). Every `/admin` operation requires this role. |

Send cookies on same-origin requests. For custom POST, PUT, PATCH and DELETE send `Origin` matching the configured origin and `X-HN-Request: 1`, including public Finder and bodyless mutations. Browsers supply Origin. Except for binary media and CSV downloads, use `Content-Type: application/json`. Accept JSON. Use `Cache-Control: no-store` for private and mutable data. No cross-origin credential sharing. See [security](Security-Guidelines.md) for limits, cookies and rejection rules.

- Request columns list all path-independent input. Braces in paths denote required parameters. `{id}`, `{variantId}` and `{fragranceId}` are UUIDs, `{customerId}` is an opaque auth ID, `{slug}` is a lowercase slug. GET input is query data. Other input is a JSON object unless marked as a header. A dash means no additional input.
- `Type{field:type}` defines a JSON object. `+` combines fields, `[]` denotes an array, `?` after a field name means optional and `?` after its type means nullable. Literals in capitals are case-sensitive strings. All other fields are required. Reject unknown input, duplicate scalar query keys, malformed numbers, repeated list values and empty patches. A patch replaces supplied arrays completely. No implicit null clearing.
- `ID` = UUID string, `UserID` = nonempty opaque string up to 128 characters, `Time` = UTC RFC 3339 timestamp, `Count` = nonnegative safe integer, `Money` = nonnegative safe integer centavos, `Name` = trimmed 1–100 characters, `Slug` = 1–80 lowercase ASCII letters or digits in single-hyphen-separated segments. `Text` = trimmed plain text 1–2000 characters. `bool` is a JSON boolean. No HTML. Encode query booleans as `true` or `false` and integers as unsigned decimal strings.
- A successful response contains `{data:T}` for the indicated shape. `Page<T>` means `{data:T[],meta:{page:Count,pageSize:Count,total:Count,totalPages:Count}}`. Pages accept `page` (1–10000, default 1) and `pageSize` (1–50, default 20). Total counts matching records before slicing. Empty results have zero pages and out-of-range pages return empty arrays. Default order is newest first then ID ascending, unless overridden. For join rows use the target ID as tie-breaker. `204` has no body.
- A 201 response includes `Location` of the created resource where a detail route exists. `PUT` sets absolute state. Mutations return 200 unless specified. Adding required fields or changing meanings requires a new API version.

### Errors

Return `{error:{code:string,message:string,requestId:string,fields?:{[fieldPath]:string[]}}}`. Echo the server-generated ID in `X-Request-Id`. Field paths use dotted keys and zero-based indices. Do not echo submitted values.

| HTTP | Codes and use |
|---|---|
| 400 | `BAD_REQUEST` malformed JSON, malformed query encoding or missing required Idempotency-Key |
| 401 | `AUTH_REQUIRED` missing, invalid or expired identity on a protected resource |
| 403 | `FORBIDDEN` wrong role or suspended identity, `ORIGIN_REJECTED` invalid mutation context |
| 404 | `NOT_FOUND` absent, unpublished, archived public resource or another customer's resource |
| 405 | `METHOD_NOT_ALLOWED` with Allow for known paths |
| 409 | `DUPLICATE` unique conflict, `IN_USE` protected reference, `INVALID_STATE`, `STALE_STOCK`, `OUT_OF_STOCK`, `ITEM_UNAVAILABLE`, `QUOTE_CHANGED`, `IDEMPOTENCY_CONFLICT` |
| 413 / 415 | `BODY_TOO_LARGE` / `UNSUPPORTED_MEDIA_TYPE` |
| 422 | `VALIDATION_ERROR` field or range failure, `EMPTY_CART`, `INVALID_COUPON` for an unavailable code, `REVIEW_INELIGIBLE` for a missing delivered purchase |
| 429 | `RATE_LIMITED` with Retry-After in seconds |
| 500 / 503 | `INTERNAL_ERROR` unexpected failure or `TEMPORARILY_UNAVAILABLE` exhausted transient retries |

Apply these statuses wherever their conditions occur. For stock, availability or quote conflicts refetch the cart and quote. A recorded simulated decline is a successful resource creation.

```json
{
  "error": {
    "code": "OUT_OF_STOCK",
    "message": "The requested quantity is no longer available.",
    "requestId": "bebe4546-c895-44ed-bb21-36cb33224f56",
    "fields": { "lines.0.quantity": ["Refresh your cart and choose an available quantity."] }
  }
}
```

## Better Auth boundary

Mount [Better Auth for Next.js](https://better-auth.com/docs/integrations/next) at `/api/auth/[...all]`. These paths are **absolute**. Use the pinned Better Auth client and its native session cookies, status codes, validation, success payloads and errors. The v1 envelope, custom header and pagination do not apply. The table specifies the application-facing subset. Preserve library origin and CSRF protections and verify the actual client contract against the pinned release.

| Method and absolute path | Access | Input | Expected result |
|---|---|---|---|
| `POST /api/auth/sign-up/email` | Public | `{name:Name,email:string,password:string}` | Registered CUSTOMER and session on automatic sign-in |
| `POST /api/auth/sign-in/email` | Public | `{email:string,password:string}` | User and session cookie |
| `GET /api/auth/get-session` | Public | — | Current session and user, or null |
| `POST /api/auth/sign-out` | Session | Empty object | Session invalidated and cookie cleared |
| `POST /api/auth/update-user` | Session | `{name:Name}` | Name updated |
| `POST /api/auth/change-password` | Session | `{currentPassword:string,newPassword:string,revokeOtherSessions:true}` | Password changed and other sessions revoked |

Use valid email addresses up to 254 characters and new passwords of 15–128 characters. Reject attempts to set role or status. Native failures include invalid credentials, invalid sessions, validation and throttling. Display generic authentication failures. No social login, email delivery or public role assignment. See [email/password](https://www.better-auth.com/docs/authentication/email-password) and [user settings](https://www.better-auth.com/docs/concepts/users-accounts).

## Catalog and discovery

The product page renders [related fragrances](Architecture.md#phase-10-checks) from its public catalog snapshot. These suggestions stay outside the fragrance detail response. `POST /finder` scores only the submitted preferences.

The [comparison page](Architecture.md#phase-12-checks) loads its catalog on the server. The shortlist stays in the current tab. Shopping uses the existing cart and wishlist operations with the selected variant ID and fragrance ID respectively.

All operations in this section are **Public**. A product is a fragrance. Only a variant can be purchased. Bottle keys are citrus, rose, amber, violet, cedar, marine, solar, iris, oud, cove, palm and vinyl. Storefront price inputs `minPhp` and `maxPhp` use pesos and convert to integer centavos for the filters below.

| Shape | Fields |
|---|---|
| Brand | `{id:ID,slug:Slug,name:Name,story:Text,kind:HOUSE or PARTNER}` |
| Collection | `{id:ID,slug:Slug,name:Name,story:Text}` |
| Term | `{id:ID,name:Name}` |
| Variant | `{id:ID,sku:string,concentration:Concentration,sizeMl:Count,unitPrice:Money,available:bool}` |
| Card | `{id:ID,slug:Slug,name:Name,brand:Brand,imageKey:string,family:Family,intensity:Intensity,fromPrice:Money,available:bool}` |
| Fragrance | `Card + {story:Text,collections:Collection[],moods:Mood[],occasions:Occasion[],notes:{top:Term[],heart:Term[],base:Term[]},accords:Term[],variants:Variant[],ratingCount:Count,averageRating:number?,distribution:Count[5]}` |
| Facets | `{notes:Term[],accords:Term[],families:Family[],intensities:Intensity[],concentrations:Concentration[],sizesMl:Count[],moods:Mood[],occasions:Occasion[]}` |

`Family` values are FRESH, FLORAL, WOODY, AMBER, GOURMAND. `Intensity` is LIGHT, MODERATE or BOLD. `Concentration` is EDC, EDT, EDP or PARFUM. `Mood` is BRIGHT, CALM, CONFIDENT or MYSTERIOUS. `Occasion` is EVERYDAY, WORK, EVENING or SPECIAL. These are demo tags, independent of collection names. `imageKey` selects an approved local still and its matching bottle design.

| Method and path | Query or body | Success |
|---|---|---|
| `GET /fragrances` | Page and filters below | 200 `Page<Card>` |
| `GET /fragrances/{slug}` | — | 200 Fragrance |
| `GET /brands` | Page, optional `q` | 200 `Page<Brand>` by name |
| `GET /brands/{slug}` | — | 200 Brand |
| `GET /collections` | Page | 200 `Page<Collection>` by name |
| `GET /collections/{slug}` | — | 200 Collection |
| `GET /facets` | — | 200 Facets drawn from the public catalog |
| `POST /finder` | FinderInput | 200 Match[] of length 0–3 |

`q` is a trimmed 1–100 character literal, matching name or maker case-insensitively. Brand search matches brand name. Optional fragrance filters follow.

| Parameter | Meaning |
|---|---|
| `brand`, `collection` | Slugs, one per parameter |
| `noteId`, `accordId` | Term UUIDs, note at any stage |
| `family`, `intensity`, `concentration` | Single vocabulary values |
| `sizeMl` | Integer 1–1000 |
| `minPrice`, `maxPrice` | Inclusive unit prices, 0–100000000, min ≤ max |
| `inStock` | true requires stock, false requires zero stock, omit for both |
| `sort` | `newest` default, `price_asc`, `price_desc` or `name_asc`, tie-break by fragrance ID ascending |

Combine filters with AND. One active variant must meet every variant predicate. `fromPrice` is the cheapest matching variant and `available` indicates any matching stock. Sort prices by that minimum. A detail fetch returns all active variants, ordered by unitPrice then ID. Term lists respect editorial position. Use `GET /fragrances?collection=nox&concentration=EDP&sizeMl=50&maxPrice=500000&inStock=true&sort=price_asc` for a filtered collection.

`FinderInput{occasion?:Occasion,mood?:Mood,family?:Family,intensity?:Intensity,maxPrice?:Money}` accepts the same price bounds. Omit indifferent answers. `Match{fragrance:Card,variant:Variant,score:Count,reasons:string[]}` follows the [scoring rules](Architecture.md#consistency-and-business-rules). Exclude unavailable and over-budget SKUs. Empty matches are a valid response. The list has no pagination. Every result pairs a fragrance with its cheapest available qualifying bottle, so `fromPrice` equals the selected unit price. The selected product URL uses `/fragrances/{slug}?sku={sku}`. The local process allows 30 Finder requests per minute independently of other custom requests. No answers are saved.

```json
{
  "occasion": "EVENING",
  "mood": "MYSTERIOUS",
  "family": "AMBER",
  "intensity": "BOLD",
  "maxPrice": 500000
}
```

## Cart, wishlist and account

`CartLine{variantId:ID,fragranceId:ID,name:Name,sku:string,sizeMl:Count,concentration:Concentration,quantity:Count,unitPrice:Money,state:READY or INSUFFICIENT or UNAVAILABLE}`. `Cart{lines:CartLine[],subtotal:Money}` sums current prices for all lines including flagged ones. UNAVAILABLE means a hidden product or archived variant. INSUFFICIENT means too little stock for the requested quantity. READY means neither condition applies. At checkout every line must be READY. `Merge{cart:Cart,reducedVariantIds:ID[]}` identifies lines capped at ten. `Profile{id:UserID,name:Name,email:string,role:CUSTOMER}`.

| Method and path | Access | Input | Success |
|---|---|---|---|
| `GET /cart` | Shop | — | 200 Cart, empty if absent |
| `PUT /cart/items/{variantId}` | Shop | `{quantity:1–10}` integer | 200 Cart with absolute quantity |
| `DELETE /cart/items/{variantId}` | Shop | — | 200 Cart, missing line is harmless |
| `DELETE /cart` | Shop | — | 204 clear contents |
| `POST /cart/merge` | Customer | — | 200 Merge, consumes guest cookie once |
| `GET /wishlist` | Customer | Page | 200 `Page<Card>` in saved order, newest first |
| `PUT /wishlist/items/{fragranceId}` | Customer | — | 204 saved once |
| `DELETE /wishlist/items/{fragranceId}` | Customer | — | 204 even if already absent |
| `GET /me` | Customer | — | 200 Profile |

A guest receives `hn_cart` on first successful addition. An authenticated cart always belongs to the session customer. Call merge after registration or sign-in before refreshing the customer cart. A repeated merge returns no reductions. A cart edit cannot add an unavailable SKU or exceed current stock. A later stock reduction flags the line. No stock reservations. Hide unpublished wishlist items and allow removal by ID. Use Better Auth for profile edits.

## Checkout and orders

### Data shapes

| Name | Fields or validation |
|---|---|
| Address | `{recipient:Name,mobile:string,street:string,barangay:Name,city:Name,province:Name,postalCode:string,country:"PH"}`. Mobile is `+639` followed by nine digits. Street 1–180 characters, postal code exactly four digits including leading zeros. Province accepts Metro Manila. |
| QuoteLine | `{variantId:ID,quantity:Count,unitPrice:Money}`, unique variant, quantity 1–10 |
| Totals | `{currency:"PHP",subtotal:Money,discount:Money,shipping:Money,total:Money}` |
| Quote | `Totals + {lines:QuoteLine[],couponCode:string?}`, nonempty and sorted by variant ID |
| Place | `{address:Address,expected:Quote,simulation:APPROVE or DECLINE,method?:PaymentMethod}` |
| OrderItem | `QuoteLine + {id:ID,brandName:Name,fragranceName:Name,sku:string,concentration:Concentration,sizeMl:Count,lineTotal:Money}` |
| Payment | `{provider:"SIMULATED",method:PaymentMethod?,reference:ID,createdAt:Time,collectedAt:Time?,status:PAID or FAILED or UNPAID or VOIDED or PARTIALLY_REFUNDED or REFUNDED,amount:Money,refundedAt:Time?}` |
| OrderStatus | PAYMENT_FAILED, PAID, CONFIRMED, PROCESSING, SHIPPED, DELIVERED, DELIVERY_FAILED, RETURNED or CANCELLED |
| OrderSummary | `Totals + {id:ID,createdAt:Time,status:OrderStatus,payment:Payment,trackingRef:string?}` |
| Event | `{sequence:Count,status:OrderStatus,createdAt:Time,trackingRef:string?}` in ascending sequence, starting at 1 |
| Order | `OrderSummary + {address:Address,items:OrderItem[],events:Event[],refunds:{reference:ID,amount:Money,createdAt:Time}[],couponCode:string?}` |

Every operation in this checkout and orders table requires **Customer**. Use the current customer cart exclusively. See [transaction rules](Architecture.md#consistency-and-business-rules).

| Method and path | Input | Success |
|---|---|---|
| `POST /checkout/quote` | `{couponCode?:string}` or `{}` without a coupon | 200 Quote |
| `POST /checkout` | Place and required `Idempotency-Key` header (UUID) | 201 Order with `Location: /api/v1/orders/{id}` on creation, 200 Order without `Location` on identical replay |
| `GET /orders` | Page, optional `status:OrderStatus` | 200 `Page<OrderSummary>` |
| `GET /orders/{id}` | — | 200 Order, includes full tracking timeline |

Server recomputation is authoritative. Subtotal sums unitPrice × quantity. Apply one [coupon](#coupons) or use zero discount. Quote and order detail always include the code or null. Older placement bodies may omit `expected.couponCode` for no coupon. Add 15000 for shipping. Total equals subtotal minus discount plus shipping. The quote response is copied into `expected` for comparison. On conflict refresh before accepting a new amount. Hold the same key and payload through timeouts and transient errors. Key scope is one customer, retained with the order. A changed payload under a committed key returns 409 IDEMPOTENCY_CONFLICT.

If an identical retry receives 429, the earlier attempt may already have created an order. Wait the number of seconds in `Retry-After` and preserve the key and payload for the [customer’s manual retry](Architecture.md#consistency-and-business-rules). A 429 alone does not require a fresh quote.

**Example quote response** for one ₱3,200.00 bottle with `DAWN10` applied and ₱150.00 shipping

```json
{
  "data": {
    "currency": "PHP",
    "lines": [
      { "variantId": "10000000-0000-4000-8000-000000000001", "quantity": 1, "unitPrice": 320000 }
    ],
    "subtotal": 320000,
    "couponCode": "DAWN10",
    "discount": 32000,
    "shipping": 15000,
    "total": 303000
  }
}
```

**Example checkout request** with `Idempotency-Key: 60000000-0000-4000-8000-000000000001` and fictional data

```json
{
  "address": {
    "recipient": "Demo Shopper",
    "mobile": "+639000000000",
    "street": "12 Sample Street",
    "barangay": "Sample Barangay",
    "city": "Quezon City",
    "province": "Metro Manila",
    "postalCode": "1100",
    "country": "PH"
  },
  "expected": {
    "currency": "PHP",
    "lines": [
      { "variantId": "10000000-0000-4000-8000-000000000001", "quantity": 1, "unitPrice": 320000 }
    ],
    "subtotal": 320000,
    "couponCode": "DAWN10",
    "discount": 32000,
    "shipping": 15000,
    "total": 303000
  },
  "simulation": "APPROVE"
}
```

**Example order history response** after approval

```json
{
  "data": [
    {
      "id": "20000000-0000-4000-8000-000000000001",
      "createdAt": "2026-12-12T03:00:00Z",
      "status": "PAID",
      "currency": "PHP",
      "subtotal": 320000,
      "discount": 32000,
      "shipping": 15000,
      "total": 303000,
      "trackingRef": null,
      "payment": { "provider": "SIMULATED", "method": null, "reference": "90000000-0000-4000-8000-000000000001", "createdAt": "2026-12-12T03:00:00Z", "collectedAt": "2026-12-12T03:00:00Z", "status": "PAID", "amount": 303000, "refundedAt": null }
    }
  ],
  "meta": { "page": 1, "pageSize": 20, "total": 1, "totalPages": 1 }
}
```

DECLINE creates a PAYMENT_FAILED order with FAILED payment and no inventory or cart changes. A deliberate retry uses a new key. PaymentMethod is COD, GCASH, MAYA, MARIBANK, UNIONBANK, BDO or BPI. COD only accepts APPROVE. Acceptance creates CONFIRMED, deducts stock and clears the cart. COD remains UNPAID until collection at delivery. Digital approval records PAID immediately. Omitting method preserves the legacy simulation digest and PAID fulfillment on approval. A changed method conflicts under the same key. No financial credentials or bank connections are accepted.

## Administration

Every operation here requires **Admin**. List requests accept Page. Use `archived=true` for archived rows only or `false` for active only on archivable lists. Omission includes both. `q` uses the public search length and matching rules. It matches name for reference data, name or maker for fragrances, SKU for inventory and name or email for customers. Admin creates return 201. Partial updates return the full updated resource. Patches accept only mutable fields from the referenced input.

### Catalog writes and reads

| Shape | Fields |
|---|---|
| BrandInput | `{name:Name,slug:Slug,story:Text}`. New brands are PARTNER. |
| CollectionInput | `{name:Name,slug:Slug,story:Text}` |
| ManagedBrand / ManagedCollection | Brand or Collection respectively plus `{archived:bool}` |
| ProductInput | `{brandId:ID,name:Name,slug:Slug,story:Text,imageKey:string,family:Family,intensity:Intensity,moods:Mood[],occasions:Occasion[],collectionIds:ID[],notes:{top:ID[],heart:ID[],base:ID[]},accordIds:ID[]}` |
| ProductRecord | `ProductInput + {id:ID,status:DRAFT or PUBLISHED or ARCHIVED}` |
| VariantInput | `{sku:string,concentration:Concentration,sizeMl:Count,unitPrice:Money}`. SKU 3–48 uppercase ASCII letters, digits or hyphens. Size 1–1000 ml. Price 1–100000000. |
| VariantRecord | `VariantInput + {id:ID,fragranceId:ID,archived:bool}` |

Use distinct values per array. Cap each ID array at 32. Use a known local image key up to 120 characters. The order of note IDs within a stage and accord IDs sets display position. Publishing requires at least one member of every array, valid live references and a live variant. New fragrances start as DRAFT. Switch to DRAFT before removing the last required relationship. Preserve the seeded house identity and core collection slugs. Archive by PATCH. Reactivation uses `archived:false` or DRAFT followed by publication. No destructive catalog deletion except unused vocabulary.

| Method and path | Input | Success |
|---|---|---|
| `GET /admin/brands` | `q?, archived?` | 200 `Page<ManagedBrand>` |
| `POST /admin/brands` | BrandInput | 201 ManagedBrand |
| `PATCH /admin/brands/{id}` | Partial BrandInput plus optional `archived` | 200 ManagedBrand |
| `GET /admin/collections` | `q?, archived?` | 200 `Page<ManagedCollection>` |
| `POST /admin/collections` | CollectionInput | 201 ManagedCollection |
| `PATCH /admin/collections/{id}` | Partial CollectionInput plus optional `archived` | 200 ManagedCollection |
| `GET /admin/notes` | `q?` | 200 `Page<Term>` |
| `POST /admin/notes` | `{name:Name}` | 201 Term |
| `PATCH /admin/notes/{id}` | `{name:Name}` | 200 Term |
| `DELETE /admin/notes/{id}` | — | 204 if unreferenced |
| `GET /admin/accords` | `q?` | 200 `Page<Term>` |
| `POST /admin/accords` | `{name:Name}` | 201 Term |
| `PATCH /admin/accords/{id}` | `{name:Name}` | 200 Term |
| `DELETE /admin/accords/{id}` | — | 204 if unreferenced |
| `GET /admin/fragrances` | `q?, brandId?:ID, status?:DRAFT or PUBLISHED or ARCHIVED` | 200 `Page<ProductRecord>` |
| `POST /admin/fragrances` | ProductInput | 201 ProductRecord with `Location: /api/v1/admin/fragrances/{id}` |
| `GET /admin/fragrances/{id}` | — | 200 ProductRecord |
| `PATCH /admin/fragrances/{id}` | Partial ProductInput plus optional `status` | 200 ProductRecord |
| `GET /admin/fragrances/{id}/variants` | `archived?` | 200 `Page<VariantRecord>` |
| `POST /admin/fragrances/{id}/variants` | VariantInput | 201 VariantRecord, stock starts at zero |
| `PATCH /admin/variants/{id}` | Partial VariantInput excluding sku, optional `archived` | 200 VariantRecord |

### Stock, customers, orders and reporting

| Shape | Fields |
|---|---|
| Stock | `{variantId:ID,sku:string,onHand:Count,lowStockThreshold:Count,low:bool}` |
| Movement | `{id:ID,variantId:ID,delta:integer,balanceAfter:Count,cause:ADJUSTMENT or SALE or REVERSAL or RETURN,inspectionLineId:ID?,reason:string,actorId:UserID,orderItemId:ID?,createdAt:Time}` |
| CustomerRecord | `Profile + {status:ACTIVE or SUSPENDED,createdAt:Time}` |
| ManagedOrderSummary / ManagedOrder | OrderSummary or Order respectively plus `{customerId:UserID}` |
| Dashboard | `{currency:"PHP",paidRevenue:Money,orderCount:Count,paidCount:Count,lowStockCount:Count}` over all time. Count attempts, payments with a positive retained balance and nonarchived low-stock variants respectively. |

| Method and path | Input | Success |
|---|---|---|
| `GET /admin/dashboard` | — | 200 Dashboard |
| `GET /admin/inventory` | `q?, low?:bool, archived?:bool` | 200 `Page<Stock>` |
| `GET /admin/inventory/{variantId}/movements` | Page only | 200 `Page<Movement>` |
| `PATCH /admin/inventory/{variantId}` | `{lowStockThreshold:0–1000000}` integer | 200 Stock |
| `POST /admin/inventory/{variantId}/adjustments` | `{expectedOnHand:Count,delta:integer,reason:string}` | 201 Movement |
| `GET /admin/customers` | `q?, status?:ACTIVE or SUSPENDED` | 200 `Page<CustomerRecord>` |
| `GET /admin/customers/{customerId}` | — | 200 CustomerRecord |
| `PATCH /admin/customers/{customerId}` | `{status:ACTIVE or SUSPENDED,reason?:string} (reason required on suspension)` | 200 CustomerRecord |
| `GET /admin/orders` | `customerId?:UserID, status?:OrderStatus` | 200 `Page<ManagedOrderSummary>` |
| `GET /admin/orders/{id}` | — | 200 ManagedOrder |
| `POST /admin/orders/{id}/transitions` | `{expectedStatus:OrderStatus,status:OrderStatus,trackingRef?:string,reason?:string,inspections?:{orderItemId:ID,resellable:Count,damaged:Count}[]}` | 200 ManagedOrder |

Adjustment delta must be nonzero with magnitude at most 1000000. Reason is 1–240 characters. A stale expected balance or negative result returns 409 STALE_STOCK. Refetch after a timeout before attempting another adjustment. Low means onHand ≤ lowStockThreshold. Customer operations exclude admins and never change roles.

Advance CONFIRMED or legacy PAID → PROCESSING → SHIPPED → DELIVERED. Supply a trackingRef of 1–64 letters, digits or hyphens on dispatch only. Cancellation before shipment reverses stock and voids unpaid COD or refunds prepaid purchases. Explain a named prepaid cancellation. For SHIPPED → DELIVERY_FAILED → RETURNED, keep tracking and require reasons at both steps. Void COD on failure. Supply inspections for every order item on warehouse receipt, when prepaid purchases are refunded. Only resellable stock returns to inventory. Stale transitions return 409.

## Operator profiles and returns

All three profiles see aggregate reports and manage inventory. Catalog and Super manage products and coupons. Operations and Super manage customers, reviews, fulfillment, inspections and refunds. Only Operations handles initial return decisions and shortages. A different Super adjudicates appeals. Only Super manages staff. Session revocation follows suspension or reassignment.

| Method and path | Input and access | Success |
|---|---|---|
| `GET /admin/staff` | Super, Page | 200 staff page with id, name, profile, status and lastLoginAt |
| `PATCH /admin/staff/{adminId}` | Super, opaque adminId, expectedProfile, expectedStatus, profile, status and reason for suspension | 200 updated staff |
| `GET /admin/activity` | Admin, Page and optional q, actorId, category, action, from, to | 200 activity page |
| `GET /admin/activity/export` | Same scope and filters without pagination | 200 UTF-8 CSV |
| `GET /orders/{id}/returns` | Owner, order ID | 200 array of cases |
| `POST /orders/{id}/returns` | Owner, order ID, Idempotency-Key UUID, lines of variantId and quantity, reason, explanation, optional mediaIds | 201 case or 200 matching replay |
| `GET /admin/orders/{id}/returns` | Operations or Super, order ID | 200 array of cases |
| `POST /me/returns/{id}/actions` | Owner, case ID, expectedRevision, action SHIP with trackingRef or APPEAL with reason | 200 case |
| `POST /admin/returns/{id}/actions` | Authorized admin, case ID, expectedRevision, action APPROVE, REJECT, UPHOLD, OVERTURN, RECEIVE, INSPECT or REFUND | 200 case |
| `PUT /me/reviews/{id}/helpful` | Other customer, approved review, no body | 200 helpfulCount |
| `DELETE /me/reviews/{id}/helpful` | Voter, approved review, no body | 200 helpfulCount |
| `POST /media` | Customer, purpose query REVIEW or RETURN, raw bytes with matching MIME | 201 id |
| `GET /media/{id}` | Public while approved, otherwise owner or authorized staff | 200 JPEG or WebM, 206 single byte range, 416 invalid range |

Profiles are SUPER, OPERATIONS and CATALOG. Activity dates are inclusive Manila calendar days. Super can query all events, others see their own. Activity excludes private explanations. The CSV uses identical permissions and filters.

A case includes orderId, id, status, revision, reason, explanation, media, line counts, dated events and appeal eligibility. Reasons use 1–240 characters. Explain rejections, appeals, final decisions, shortages and refunds. INSPECT accepts lines of variantId, resellable, damaged and missing counts. Counts must match the approved quantities. Use the returned revision for each next action. The delivery and decision windows exclude the instant 168 hours after each notice. A verified unit can settle once. The last credited unit also refunds delivery. A stale action or duplicate claim returns 409.

Attachment fields are id and mime. Upload up to five JPEG, PNG or WebP images (5 MiB and 16 MP each), plus one MP4 or WebM for reviews only (25 MiB, 15 seconds, 1080p). See [media handling](Media.md). Cross-purpose or unauthorized reads fail closed. An expired or hidden attachment may return 404. The v1 checkout input remains backward compatible. Refresh strict response consumers together with this release for new states and fields.

## Verified reviews

`Review{id:ID,fragranceId:ID,rating:integer,body:Text?,alias:string,helpfulCount:Count,sizeMl:Count?,concentration:Concentration?,longevity:integer?,projection:integer?,scentAccuracy:integer?,media:Attachment[],createdAt:Time}` exposes no buyer ID. `OwnReview` adds `{status:PENDING or APPROVED or REJECTED}`. `ManagedReview` adds `{customerId:UserID,moderatedAt:Time?,moderatedBy:UserID?}` to OwnReview. Only a customer with a DELIVERED order containing the fragrance may submit one review per fragrance. Rating and optional attributes are integers 1–5. Omitted or blank comments are stored as null. Supply variantId when several delivered sizes qualify. Distribution counts run from one to five stars. Creation starts PENDING. Fragrance detail counts approved reviews only. The mean rounds to one decimal and is null for zero reviews. Card fields stay unchanged.

| Method and path | Access | Input | Success |
|---|---|---|---|
| `GET /fragrances/{slug}/reviews` | Public | Page, sort newest (default), highest, lowest or helpful | 200 `Page<Review>` approved only |
| `POST /fragrances/{slug}/reviews` | Customer | `{rating:integer,body?:Text,variantId?:ID,longevity?:integer,projection?:integer,scentAccuracy?:integer,mediaIds?:ID[]}` | 201 OwnReview |
| `GET /me/reviews` | Customer | Page | 200 `Page<OwnReview>` |
| `GET /admin/reviews` | Admin | Page, optional `status` from OwnReview | 200 `Page<ManagedReview>` |
| `PATCH /admin/reviews/{id}` | Admin | `{status:APPROVED or REJECTED,reason?:string} (reason required on rejection)` | 200 ManagedReview |

The product must be publicly visible for both slug routes. A delivered variant qualifies even after that size is archived. The server derives the author from the session. Return 422 `REVIEW_INELIGIBLE` before delivery and 409 `DUPLICATE` for any repeat, including after rejection. Use plain text and omit personal information. Customer and admin history retain submissions after archival. Only administrators can change visibility. Each decision sets the current moderator and UTC time, including corrections. An unknown review returns 404.

## Coupons

`CouponInput{code:string,percentOff:integer,startsAt:Time,endsAt:Time,active:bool}`. Code is 3–32 uppercase ASCII letters or digits, immutable and unique. Percentage is 1–100. Supply UTC times with at most millisecond precision. Start must precede end, including after a partial edit. `Coupon` adds `{id:ID}`. The active filter selects the enabled flag, including scheduled and expired codes. Duplicate codes return 409 DUPLICATE, unknown IDs return 404 and invalid fields or schedules return 422 VALIDATION_ERROR.

A single enabled code applies at server time in [startsAt, endsAt), with no usage cap. Discount equals floor(subtotal × percentOff / 100) in centavos. Delivery stays at 15000 even at 100%. Recheck the code from `expected` during placement. Unknown, paused, future and expired codes return 422 INVALID_COUPON. A changed amount returns 409 QUOTE_CHANGED. Review a fresh quote before submitting again. Committed replays, receipts and refunds use the recorded amounts even if an operator changes the coupon.

| Method and path | Access | Input | Success |
|---|---|---|---|
| `GET /admin/coupons` | Admin | Page, optional `active:bool` | 200 `Page<Coupon>` |
| `POST /admin/coupons` | Admin | CouponInput | 201 Coupon |
| `PATCH /admin/coupons/{id}` | Admin | Partial CouponInput excluding code | 200 Coupon |

## Sales reports

`GET /admin/dashboard` retains lifetime sales and current stock. To isolate a period, send two UTC timestamps with seconds, a `Z` suffix and up to three fractional digits. The result is one `data` object without pagination.

| Method and path | Access | Input | Success |
|---|---|---|---|
| `GET /admin/analytics` | Admin | Required `from:Time,to:Time` | 200 `{currency:"PHP",paidRevenue:Money,orderCount:Count,paidCount:Count}` |

Include orders created at or after `from` and strictly before `to`. Require `from < to` and a maximum span of 366 days. Missing, repeated, unknown or invalid parameters return 422 `VALIDATION_ERROR`. A missing session returns 401 and a customer or suspended operator receives 403.

Count all recorded attempts, including declines and cancellations. Count a payment once when collection minus completed refunds is positive. Sum that retained balance for paidRevenue. Use the recorded amount after discounts including shipping. A refund removes revenue from the original order period. An empty interval returns all three numbers as zero.

For 12 December 2026 in Manila, request `GET /api/v1/admin/analytics?from=2026-12-11T16:00:00Z&to=2026-12-12T16:00:00Z`. One decline, one refund and one discounted delivery could yield the following response.

```json
{
  "data": {
    "currency": "PHP",
    "paidRevenue": 303000,
    "orderCount": 3,
    "paidCount": 1
  }
}
```

## OpenAPI, Scalar and testing

Use [Scalar](http://localhost:3000/docs) with the same local server as the store. The application loads the renderer and [OpenAPI 3.1.1 document](http://localhost:3000/api/v1/openapi.json) locally. Both resources sit outside the data envelope. The server URL is `/api/v1`. No third-party proxy, external fonts, agent chat or telemetry is needed.

1. In **Discovery**, choose **List fragrances**, then **Test** and **Send**. Try **Find a fragrance** to send the sample JSON. Both are safe to repeat.
2. Use **Better Auth** in the top bar for native paths and input fields. [Sign in](http://localhost:3000/sign-in) through the website and reopen the reference in the same browser profile. Leave the client authentication selector empty. Cookies travel automatically. Never paste cookies or passwords into examples.
3. Writes change the connected local database. Replace sample IDs with actual identifiers. For checkout, fetch a fresh quote and supply a new UUID. Retry an uncertain submission with the original body and key. Use the disposable test environment for repeated write scenarios.

`src/contracts/catalog-api.ts` defines the operation registry. `src/contracts/openapi.ts` derives parameters, role requirements, headers and responses from it. The separate profile handler uses the same registered customer shape. The [OpenAPI specification](https://spec.openapis.org/oas/v3.1.1.html) is checked by the test suite together with the implemented path tables, examples and access rules. Keep Better Auth out of v1.

### Postman walkthrough

Import [Hemera Nox · Local store](Hemera-Nox.postman_collection.json) into a private local Postman workspace. Keep the environment and run output private. This is a write exercise. **Each complete run leaves two synthetic customers, an archived fragrance and SKU, three receipts, one moderated review, one paused coupon, stock movements and ₱3,030.00 of simulated paid revenue.** The collection never deletes history. Use a disposable seeded copy when dashboard totals must stay unchanged.

1. Start with an empty cookie jar for localhost. Leave cookies enabled. Use the default `baseUrl` of `http://localhost:3000` for the local demo or `http://localhost:3100` for a separately running isolated browser test server. The selected database must have the original published Amber Hour fragrance and its vocabulary.
2. In a private environment, set `adminEmail` and `adminPassword` to that database's synthetic operator credentials. Use the local seed values for the demo. Keep them out of the collection. Run all folders once in order with no concurrent sales. [Postman local variables](https://learning.postman.com/docs/tests-and-scripts/write-scripts/postman-sandbox-reference/pm-variables/) retain generated IDs, quotes and attempt keys for that run only.
3. The operator creates a draft, receives two bottles, rejects a stale adjustment, publishes and creates an enabled 10% coupon. After sign-out the guest adds one bottle. Registration and a repeated merge produce one cart line. A decline preserves it. Approval, replay and a changed payload establish the idempotency behavior. The buyer checks an unknown code, applies the coupon to the second purchase and pays ₱3,030.00 including shipping for the last bottle.
4. A different customer receives 404 for the first receipt. The operator pauses the coupon, verifies the recorded discount, delivers the discounted order, cancels the other and verifies a second cancellation fails. Check one remaining unit, one reversal, lifetime revenue and the [sales report](#sales-reports) from the decline through the final order. Every role change starts a new session.
5. The original buyer submits a review after delivery, repeats it to verify the conflict, then compares private and public results. The operator approves it, verifies the public fields and rating, then archives the fragrance and SKU. Run without other reviewers changing the queue.
6. Expect **62 requests and 116 assertions**. If interrupted, inspect the generated QA records before starting a new run. Avoid blindly repeating stock adjustments. The same collection works with [Newman](https://learning.postman.com/docs/collections/using-newman-cli/command-line-integration-with-newman/) 6.2.3 and a private environment file outside version control. Use the PostgreSQL integration tests for simultaneous requests.

#### Phase 13 manual examples

Import [Phase 13 manual examples](Phase-13.postman_collection.json) separately for COD, GCash, star-only ratings and the [13 new operations](#operator-profiles-and-returns). **Send one request at a time.** Skip the collection runner. Use fictional accounts on a disposable local store. Sign in through [Better Auth](#better-auth-boundary) in Postman with a fresh cookie jar when switching roles. Keep variables, files and exports private.

1. Read the request description and fill the blank variables from local records. Before each write, verify the role, target and body, check `X-HN-Request` under **Headers**, select **Send** once and uncheck the header without saving. Writes persist locally.
2. Copy the quote response’s `data` object into `quote` as JSON. Choose one payment method per cart. Use a fresh UUID for each new checkout or return and preserve the body and key for an uncertain retry.
3. For a return, copy a delivered receipt’s `data.id` to `orderId` and the chosen item’s `variantId` to `variantId`. Attach a [synthetic photo](Media.md#uploads-and-access) or remove `mediaIds`. Copy the case’s `id` to `caseId` and update `revision` after every action. Choose approval or the alternative rejection and appeal path.
