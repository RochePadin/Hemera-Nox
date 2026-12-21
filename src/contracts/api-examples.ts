// Synthetic identities and quotes. Replace identifiers with live local values when sending.
const variantId = "10000000-0000-4000-8000-000000000001";
const fragranceId = "30000000-0000-4000-8000-000000000001";
const brandId = "40000000-0000-4000-8000-000000000001";
const offer = {
  code: "DAWN10",
  percentOff: 10,
  active: true,
  startsAt: "2026-12-01T00:00:00Z",
  endsAt: "2027-01-01T00:00:00Z",
};
const coupon = { id: "60000000-0000-4000-8000-000000000001", ...offer };
const quote = {
  currency: "PHP",
  lines: [
    {
      variantId,
      quantity: 1,
      unitPrice: 320000,
    },
  ],
  subtotal: 320000,
  couponCode: offer.code,
  discount: 32000,
  shipping: 15000,
  total: 303000,
};
const address = {
  recipient: "Demo Shopper",
  mobile: "+639000000000",
  street: "12 Sample Street",
  barangay: "Sample Barangay",
  city: "Quezon City",
  province: "Metro Manila",
  postalCode: "1100",
  country: "PH",
};
const summary = {
  id: "20000000-0000-4000-8000-000000000001",
  createdAt: "2026-12-12T03:00:00Z",
  status: "PAID",
  currency: "PHP",
  subtotal: 320000,
  discount: quote.discount,
  shipping: 15000,
  total: quote.total,
  trackingRef: null,
  payment: {
    provider: "SIMULATED",
    method: null,
    reference: "90000000-0000-4000-8000-000000000001",
    createdAt: "2026-12-12T03:00:00Z",
    collectedAt: "2026-12-12T03:00:00Z",
    status: "PAID",
    amount: quote.total,
    refundedAt: null,
  },
};
const receipt = {
  ...summary,
  couponCode: offer.code,
  address,
  items: [
    {
      ...quote.lines[0],
      id: "70000000-0000-4000-8000-000000000001",
      brandName: "Maison Sol",
      fragranceName: "Daybreak",
      sku: "DAYBREAK-50",
      concentration: "EDP",
      sizeMl: 50,
      lineTotal: quote.subtotal,
    },
  ],
  refunds: [],
  events: [
    {
      sequence: 1,
      status: "PAID",
      createdAt: summary.createdAt,
      trackingRef: null,
    },
  ],
};
const brand = {
  name: "Maison Sol",
  slug: "maison-sol",
  story: "A small house in Manila.",
};
const collection = {
  name: "Solstice",
  slug: "solstice",
  story: "Bright compositions.",
};
const fragrance = {
  name: "Daybreak",
  slug: "daybreak",
  story: "A crisp citrus opening.",
  brandId,
  imageKey: "citrus",
  family: "FRESH",
  intensity: "LIGHT",
  moods: ["BRIGHT"],
  occasions: ["EVERYDAY"],
  collectionIds: [],
  accordIds: [],
  notes: { top: [], heart: [], base: [] },
};

export const stockConflict = {
  error: {
    code: "OUT_OF_STOCK",
    message: "The requested quantity is no longer available.",
    requestId: "bebe4546-c895-44ed-bb21-36cb33224f56",
    fields: {
      "lines.0.quantity": [
        "Refresh your cart and choose an available quantity.",
      ],
    },
  },
};

const impression = {
  rating: 5,
  body: "A bright opening that settles into soft cedar.",
};
const approved = {
  ...impression,
  sizeMl: 50,
  concentration: "EDP",
  alias: "Buyer ••••1234",
  helpfulCount: 0,
  media: [],
  longevity: null,
  projection: null,
  scentAccuracy: null,
  id: "50000000-0000-4000-8000-000000000001",
  fragranceId,
  createdAt: "2026-12-13T03:00:00Z",
};
export const requests: Record<string, unknown> = {
  "PATCH /admin/staff/{adminId}": {
    expectedProfile: "OPERATIONS",
    expectedStatus: "ACTIVE",
    profile: "CATALOG",
    status: "ACTIVE",
  },
  "POST /orders/{id}/returns": {
    lines: [{ variantId, quantity: 1 }],
    reason: "Damaged bottle",
    explanation: "The cap was cracked on arrival.",
  },
  "POST /me/returns/{id}/actions": {
    expectedRevision: 2,
    action: "SHIP",
    trackingRef: "RETURN-001",
  },
  "POST /admin/returns/{id}/actions": {
    expectedRevision: 1,
    action: "APPROVE",
  },
  "POST /fragrances/{slug}/reviews": impression,
  "PATCH /admin/reviews/{id}": { status: "APPROVED" },
  "POST /finder": {
    occasion: "EVENING",
    mood: "MYSTERIOUS",
    family: "AMBER",
    intensity: "BOLD",
    maxPrice: 500000,
  },
  "PUT /cart/items/{variantId}": { quantity: 1 },
  "POST /checkout/quote": { couponCode: offer.code },
  "POST /admin/coupons": offer,
  "PATCH /admin/coupons/{id}": { active: false },
  "POST /checkout": { address, expected: quote, simulation: "APPROVE" },
  "POST /admin/brands": brand,
  "PATCH /admin/brands/{id}": { story: brand.story },
  "POST /admin/collections": collection,
  "PATCH /admin/collections/{id}": { story: collection.story },
  "POST /admin/notes": { name: "Yuzu" },
  "PATCH /admin/notes/{id}": { name: "Green yuzu" },
  "POST /admin/accords": { name: "Mineral" },
  "PATCH /admin/accords/{id}": { name: "Mineral water" },
  "POST /admin/fragrances": fragrance,
  "PATCH /admin/fragrances/{id}": { status: "DRAFT" },
  "POST /admin/fragrances/{id}/variants": {
    sku: "DAYBREAK-50",
    sizeMl: 50,
    unitPrice: 320000,
    concentration: "EDP",
  },
  "PATCH /admin/variants/{id}": { unitPrice: 320000 },
  "PATCH /admin/inventory/{variantId}": { lowStockThreshold: 2 },
  "POST /admin/inventory/{variantId}/adjustments": {
    expectedOnHand: 0,
    delta: 2,
    reason: "Opening balance",
  },
  "PATCH /admin/customers/{customerId}": { status: "ACTIVE" },
  "POST /admin/orders/{id}/transitions": {
    expectedStatus: "PROCESSING",
    status: "SHIPPED",
    trackingRef: "HN-0123",
  },
};

const meta = { page: 1, pageSize: 20, total: 1, totalPages: 1 };
export const responses: Record<string, unknown> = {
  "GET /fragrances/{slug}/reviews": { data: [approved], meta },
  "POST /fragrances/{slug}/reviews": {
    data: { ...approved, status: "PENDING" },
  },
  "GET /me": {
    data: {
      id: "demo",
      email: "buyer@example.test",
      name: "Demo Shopper",
      role: "CUSTOMER",
    },
  },
  "GET /fragrances": {
    data: [
      {
        id: fragranceId,
        name: "Daybreak",
        slug: "daybreak",
        brand: { ...brand, id: brandId, kind: "PARTNER" },
        family: "FRESH",
        intensity: "LIGHT",
        imageKey: "citrus",
        available: true,
        fromPrice: 320000,
      },
    ],
    meta,
  },
  "GET /cart": { data: { lines: [], subtotal: 0 } },
  "POST /finder": { data: [] },
  "POST /checkout/quote": { data: quote },
  "GET /admin/coupons": { data: [coupon], meta },
  "POST /admin/coupons": { data: coupon },
  "PATCH /admin/coupons/{id}": { data: { ...coupon, active: false } },
  "POST /checkout": { data: receipt },
  "GET /orders/{id}": { data: receipt },
  "GET /orders": { data: [summary], meta },
  "GET /admin/analytics": {
    data: {
      currency: "PHP",
      paidRevenue: quote.total,
      orderCount: 3,
      paidCount: 1,
    },
  },
  "GET /admin/dashboard": {
    data: {
      currency: "PHP",
      paidRevenue: quote.total,
      orderCount: 1,
      paidCount: 1,
      lowStockCount: 0,
    },
  },
};
