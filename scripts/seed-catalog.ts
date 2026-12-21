import { eq } from "drizzle-orm";
import { product, type Product, type Term } from "../src/contracts/catalog";
import * as t from "../src/server/db/schema";
import { adjust } from "../src/server/modules/catalog/inventory";
import { editCatalog, type Tx } from "../src/server/modules/catalog/repository";
import {
  createVariant,
  saveProduct,
} from "../src/server/modules/catalog/writes";
import { found } from "../src/server/modules/catalog/model";

type Sample = Pick<
  Product,
  | "name"
  | "slug"
  | "story"
  | "imageKey"
  | "family"
  | "intensity"
  | "moods"
  | "occasions"
> & {
  maker: string;
  collections: string[];
  notes: [string, string, string];
  accords: string[];
  price: number;
  stock: [number, number];
};

const samples: Sample[] = [
  {
    name: "First Light",
    slug: "first-light",
    maker: "hemera-nox",
    imageKey: "citrus",
    story:
      "A twist of calamansi over cool tea. Sampaguita opens slowly in the sun, leaving a trail of pale cedar.",
    family: "FRESH",
    intensity: "LIGHT",
    moods: ["BRIGHT"],
    occasions: ["EVERYDAY", "WORK"],
    collections: ["hemera"],
    notes: ["Calamansi", "Sampaguita", "Cedar"],
    accords: ["Citrus", "White floral"],
    price: 245000,
    stock: [12, 8],
  },
  {
    name: "Salt Garden",
    slug: "salt-garden",
    maker: "isla-clara",
    imageKey: "marine",
    story:
      "A coastal garden after rain. Sea salt lifts the green scent of tea leaves and a warm, dry vetiver root.",
    family: "FRESH",
    intensity: "MODERATE",
    moods: ["CALM", "BRIGHT"],
    occasions: ["EVERYDAY"],
    collections: ["hemera", "eternal"],
    notes: ["Sea salt", "Green tea", "Vetiver"],
    accords: ["Marine", "Green"],
    price: 195000,
    stock: [0, 9],
  },
  {
    name: "Rose Meridian",
    slug: "rose-meridian",
    maker: "hemera-nox",
    imageKey: "rose",
    story:
      "Petals brushed with bergamot soften into sandalwood. A quiet rose that lingers from lunch until the lamps come on.",
    family: "FLORAL",
    intensity: "MODERATE",
    moods: ["CALM"],
    occasions: ["WORK", "SPECIAL"],
    collections: ["eternal"],
    notes: ["Bergamot", "Rose", "Sandalwood"],
    accords: ["Soft floral", "Woody"],
    price: 310000,
    stock: [7, 4],
  },
  {
    name: "The Reading Room",
    slug: "reading-room",
    maker: "studio-sombra",
    imageKey: "cedar",
    story:
      "Pepper, a worn cedar desk and the last of the afternoon light. Vetiver lends the dry finish a touch of smoke.",
    family: "WOODY",
    intensity: "MODERATE",
    moods: ["CONFIDENT"],
    occasions: ["WORK", "EVENING"],
    collections: ["eternal", "nox"],
    notes: ["Black pepper", "Cedar", "Vetiver"],
    accords: ["Woody", "Spicy"],
    price: 275000,
    stock: [6, 12],
  },
  {
    name: "Amber Hour",
    slug: "amber-hour",
    maker: "hemera-nox",
    imageKey: "amber",
    story:
      "The glow of a candle at the end of dinner. Saffron threads and a dark rose settle into a veil of amber.",
    family: "AMBER",
    intensity: "BOLD",
    moods: ["MYSTERIOUS", "CONFIDENT"],
    occasions: ["EVENING", "SPECIAL"],
    collections: ["nox"],
    notes: ["Saffron", "Rose", "Amber"],
    accords: ["Spicy", "Resinous"],
    price: 360000,
    stock: [5, 2],
  },
  {
    name: "Velvet Eclipse",
    slug: "velvet-eclipse",
    maker: "studio-sombra",
    imageKey: "violet",
    story:
      "Bitter orange peel gives way to roasted cacao. Vanilla stays close to the skin long after midnight.",
    family: "GOURMAND",
    intensity: "BOLD",
    moods: ["MYSTERIOUS"],
    occasions: ["SPECIAL", "EVENING"],
    collections: ["nox"],
    notes: ["Bergamot", "Cacao", "Vanilla"],
    accords: ["Sweet", "Citrus"],
    price: 340000,
    stock: [0, 0],
  },
];

export function seedCatalog(actorId: string) {
  return editCatalog((tx) => insertSeedCatalog(tx, actorId));
}

export async function insertSeedCatalog(tx: Tx, actorId: string) {
  const existing = await tx
    .select({ id: t.brands.id })
    .from(t.brands)
    .where(eq(t.brands.kind, "HOUSE"));
  if (existing.length) return;

  const brands = await tx
    .insert(t.brands)
    .values([
      {
        name: "Hemera Nox",
        slug: "hemera-nox",
        kind: "HOUSE",
        story:
          "Our signature perfumes trace the changing light across a single day.",
      },
      {
        name: "Isla Clara",
        slug: "isla-clara",
        story:
          "Bright, airy perfumes inspired by island gardens and the Philippine coast.",
      },
      {
        name: "Studio Sombra",
        slug: "studio-sombra",
        story: "Small studies in wood, spice and the warmth of familiar rooms.",
      },
    ])
    .returning();
  const collections = await tx
    .insert(t.collections)
    .values([
      {
        name: "HEMERA",
        slug: "hemera",
        story:
          "First light. A selection of fresh, bright scents for a clear beginning.",
      },
      {
        name: "ETERNAL",
        slug: "eternal",
        story:
          "Between hours. Versatile compositions that unfold as the light changes.",
      },
      {
        name: "NOX",
        slug: "nox",
        story:
          "After dark. Warm woods, deep petals and spices for lingering evenings.",
      },
    ])
    .returning();
  const names = (key: "notes" | "accords") =>
    [...new Set(samples.flatMap((s) => s[key]))].map((name) => ({ name }));
  const notes = await tx.insert(t.notes).values(names("notes")).returning();
  const accords = await tx
    .insert(t.accords)
    .values(names("accords"))
    .returning();
  const note = (name: string) => [found(notes.find((n) => n.name === name)).id];
  const bySlug = (rows: (Term & { slug: string })[], slug: string) =>
    found(rows.find((r) => r.slug === slug)).id;
  for (const sample of samples) {
    const {
      maker,
      collections: groups,
      notes: [top, heart, base],
      accords: blend,
      price,
      stock,
      ...details
    } = sample;
    const id = crypto.randomUUID();
    const input = product.parse({
      ...details,
      brandId: bySlug(brands, maker),
      collectionIds: groups.map((s) => bySlug(collections, s)),
      notes: { top: note(top), heart: note(heart), base: note(base) },
      accordIds: blend.map(
        (name) => found(accords.find((a) => a.name === name)).id,
      ),
    });
    await saveProduct(tx, { ...input, id, status: "PUBLISHED" });
    for (const [index, delta] of stock.entries()) {
      const sizeMl = index === 0 ? 30 : 50;
      const variantId = await createVariant(tx, id, {
        sku: sample.slug.toUpperCase() + "-" + sizeMl,
        sizeMl,
        unitPrice: price + index * 110000,
        concentration: index === 0 && sample.family === "FRESH" ? "EDT" : "EDP",
      });
      if (delta > 0)
        await adjust(tx, variantId, actorId, {
          expectedOnHand: 0,
          delta,
          reason: "Opening balance",
        });
    }
  }
}
