import { z } from "zod";

export const families = [
  "FRESH",
  "FLORAL",
  "WOODY",
  "AMBER",
  "GOURMAND",
] as const;
export const intensities = ["LIGHT", "MODERATE", "BOLD"] as const;
export const concentrations = ["EDC", "EDT", "EDP", "PARFUM"] as const;
export const moods = ["BRIGHT", "CALM", "CONFIDENT", "MYSTERIOUS"] as const;
export const occasions = ["EVERYDAY", "WORK", "EVENING", "SPECIAL"] as const;
export const statuses = ["DRAFT", "PUBLISHED", "ARCHIVED"] as const;
export const stages = ["top", "heart", "base"] as const;
export const images = [
  "citrus",
  "rose",
  "amber",
  "violet",
  "cedar",
  "marine",
  "solar",
  "iris",
  "oud",
  "cove",
  "palm",
  "vinyl",
] as const;
export const coreCollections = ["hemera", "eternal", "nox"];
export const id = z.uuid();
export const slug = z
  .string()
  .max(80)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const name = z.string().trim().min(1).max(100);
export const text = z.string().trim().min(1).max(2000);
const unique = <T extends z.ZodType>(schema: T) =>
  z
    .array(schema)
    .max(32)
    .refine(
      (values) => new Set(values).size === values.length,
      "Remove duplicates.",
    );
const ids = unique(id);
export const term = z.strictObject({ name });
export const reference = term.extend({ slug, story: text });
export const referencePatch = reference
  .partial()
  .extend({ archived: z.boolean().optional() });
export const product = reference.extend({
  brandId: id,
  imageKey: z.enum(images),
  family: z.enum(families),
  intensity: z.enum(intensities),
  moods: unique(z.enum(moods)),
  occasions: unique(z.enum(occasions)),
  collectionIds: ids,
  accordIds: ids,
  notes: z.strictObject({ top: ids, heart: ids, base: ids }),
});
export const productPatch = product
  .partial()
  .extend({ status: z.enum(statuses).optional() });
export const variant = z.strictObject({
  sku: z.string().regex(/^[A-Z0-9-]{3,48}$/),
  sizeMl: z.int().min(1).max(1000),
  concentration: z.enum(concentrations),
  unitPrice: z.int().min(1).max(100000000),
});
export const variantPatch = variant
  .omit({ sku: true })
  .partial()
  .extend({ archived: z.boolean().optional() });
export const publicBrand = reference.extend({
  id,
  kind: z.enum(["HOUSE", "PARTNER"]),
});
export const card = product
  .pick({
    name: true,
    slug: true,
    imageKey: true,
    family: true,
    intensity: true,
  })
  .extend({
    id,
    brand: publicBrand,
    available: z.boolean(),
    fromPrice: variant.shape.unitPrice,
  });
export const publicVariant = variant.extend({ id, available: z.boolean() });
export const finderInput = z.strictObject({
  family: z.enum(families).optional(),
  mood: z.enum(moods).optional(),
  occasion: z.enum(occasions).optional(),
  intensity: z.enum(intensities).optional(),
  maxPrice: z.int().min(0).max(100000000).optional(),
});
export const finderMatches = z
  .array(
    z.strictObject({
      fragrance: card,
      variant: publicVariant,
      score: z.int().min(0).max(8),
      reasons: z.array(z.string()).min(1),
    }),
  )
  .max(3);
export type FinderInput = z.infer<typeof finderInput>;
export type Match = z.infer<typeof finderMatches>[number];
export const threshold = z.strictObject({
  lowStockThreshold: z.int().min(0).max(1000000),
});
export const adjustment = z.strictObject({
  expectedOnHand: z.int().nonnegative(),
  delta: z
    .int()
    .min(-1000000)
    .max(1000000)
    .refine((n) => n !== 0),
  reason: z.string().trim().min(1).max(240),
});

const numberParam = (max: number, min = 0) =>
  z
    .string()
    .regex(/^[0-9]+$/)
    .transform(Number)
    .pipe(z.int().min(min).max(max));
export const boolParam = z
  .enum(["true", "false"])
  .transform((v) => v === "true")
  .pipe(z.boolean());
export const pageQuery = z.strictObject({
  page: numberParam(10000, 1).default(1),
  pageSize: numberParam(50, 1).default(20),
});
export const searchQuery = pageQuery.extend({ q: name.optional() });
export const archivedQuery = pageQuery.extend({
  archived: boolParam.optional(),
});
export const referenceQuery = archivedQuery.extend({ q: name.optional() });
export const stockQuery = referenceQuery.extend({ low: boolParam.optional() });
export const productQuery = searchQuery.extend({
  brandId: id.optional(),
  status: z.enum(statuses).optional(),
});
export const filters = searchQuery
  .extend({
    brand: slug.optional(),
    collection: slug.optional(),
    noteId: id.optional(),
    accordId: id.optional(),
    family: z.enum(families).optional(),
    intensity: z.enum(intensities).optional(),
    concentration: z.enum(concentrations).optional(),
    sizeMl: numberParam(1000, 1).optional(),
    minPrice: numberParam(100000000).optional(),
    maxPrice: numberParam(100000000).optional(),
    inStock: boolParam.optional(),
    sort: z
      .enum(["newest", "price_asc", "price_desc", "name_asc"])
      .default("newest"),
  })
  .refine(
    (v) => (v.minPrice ?? 0) <= (v.maxPrice ?? Infinity),
    "Minimum price exceeds the maximum.",
  );

export type Filters = z.output<typeof filters>;
export type Product = z.infer<typeof product> & {
  id: string;
  status: (typeof statuses)[number];
};
export type Variant = z.infer<typeof variant> & {
  id: string;
  fragranceId: string;
  archived: boolean;
};
export type Term = z.infer<typeof term> & { id: string };
export type Collection = z.infer<typeof reference> & { id: string };
export type Brand = Collection & { kind: "HOUSE" | "PARTNER" };
export type PublicVariant = z.infer<typeof publicVariant>;
export type Card = z.infer<typeof card>;
export type Detail = Card &
  Pick<Product, "story" | "moods" | "occasions"> & {
    collections: Collection[];
    notes: Record<(typeof stages)[number], Term[]>;
    accords: Term[];
    variants: PublicVariant[];
  };
export type Stock = {
  variantId: string;
  sku: string;
  onHand: number;
  lowStockThreshold: number;
  low: boolean;
};
export type ManagedCatalog = {
  brands: (Brand & { archived: boolean })[];
  collections: (Collection & { archived: boolean })[];
  notes: Term[];
  accords: Term[];
  fragrances: Product[];
  variants: Variant[];
  inventory: Stock[];
};

export function centavos(input: string) {
  if (!/^\d{1,7}(?:\.\d{1,2})?$/.test(input)) return NaN;
  const [whole, fraction = ""] = input.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}

export function pesos(centavos: number) {
  return new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency: "PHP",
  }).format(centavos / 100);
}
