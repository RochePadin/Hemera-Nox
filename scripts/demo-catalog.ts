import {
  product,
  variant,
  type ManagedCatalog,
} from "../src/contracts/catalog";
import * as t from "../src/server/db/schema";
import { found } from "../src/server/modules/catalog/model";
import { load, type Tx } from "../src/server/modules/catalog/repository";
import { saveProduct } from "../src/server/modules/catalog/writes";
import { fixtureId } from "./demo-prepare";

export const original = [
  "first-light",
  "salt-garden",
  "rose-meridian",
  "reading-room",
  "amber-hour",
  "velvet-eclipse",
];
export function demoCatalog(namespace: string) {
  return (
    [
      [
        "Solar Veil",
        "solar",
        "hemera-nox",
        "hemera",
        "FRESH",
        "LIGHT",
        "BRIGHT",
        "EVERYDAY",
        "Dalandan",
        "Neroli",
        "White musk",
        "Citrus",
        2600,
        3700,
        "Sweet dalandan peel and neroli soften into white musk on a warm morning.",
      ],
      [
        "Iris Halo",
        "iris",
        "hemera-nox",
        "eternal",
        "FLORAL",
        "MODERATE",
        "CALM",
        "WORK",
        "Pear",
        "Iris",
        "Cashmere wood",
        "Soft floral",
        3200,
        4400,
        "Crisp pear gives a little lift to powdery iris and a soft cashmere wood trail.",
      ],
      [
        "Midnight Oud",
        "oud",
        "hemera-nox",
        "nox",
        "WOODY",
        "BOLD",
        "MYSTERIOUS",
        "EVENING",
        "Black pepper",
        "Elemi",
        "Oud",
        "Spicy",
        3800,
        5200,
        "Cracked black pepper and local elemi bring light to the deep, smoky oud base.",
      ],
      [
        "Pomelo Cove",
        "cove",
        "isla-clara",
        "hemera",
        "FRESH",
        "LIGHT",
        "BRIGHT",
        "EVERYDAY",
        "Pink pomelo",
        "Gumamela",
        "White musk",
        "Citrus",
        2100,
        3200,
        "A wedge of pink pomelo beside red gumamela. White musk settles close to the skin.",
      ],
      [
        "Palm Rain",
        "palm",
        "isla-clara",
        "eternal",
        "FRESH",
        "MODERATE",
        "CALM",
        "WORK",
        "Green mango",
        "Bamboo leaf",
        "Vetiver",
        "Green",
        2300,
        3400,
        "Green mango and wet bamboo leaves over the earthy scent of vetiver.",
      ],
      [
        "Vinyl Smoke",
        "vinyl",
        "studio-sombra",
        "nox",
        "WOODY",
        "BOLD",
        "CONFIDENT",
        "EVENING",
        "Black cherry",
        "Suede",
        "Smoked oak",
        "Woody",
        3300,
        4600,
        "Black cherry and suede in a listening room lined with smoked oak.",
      ],
    ] as const
  ).map(
    ([
      name,
      imageKey,
      maker,
      group,
      family,
      intensity,
      mood,
      occasion,
      top,
      heart,
      base,
      accord,
      small,
      large,
      story,
    ]) => {
      const slug = name.toLowerCase().replace(" ", "-");
      return {
        id: fixtureId(namespace, slug),
        maker,
        group,
        top,
        heart,
        base,
        accord,
        details: {
          name,
          slug,
          imageKey,
          story,
          family,
          intensity,
          moods: [mood],
          occasions: [occasion],
        },
        variants: [small, large].map((price, i) => {
          const sizeMl = i === 0 ? 30 : 50;
          const sku = slug.toUpperCase() + "-" + sizeMl;
          return {
            id: fixtureId(namespace, sku),
            ...variant.parse({
              sku,
              sizeMl,
              unitPrice: price * 100,
              concentration: "EDP",
            }),
          };
        }),
      };
    },
  );
}

export async function insertCatalog(
  tx: Tx,
  namespace: string,
  current: ManagedCatalog,
  scents: ReturnType<typeof demoCatalog>,
) {
  const notes = new Map(
    current.notes.map((n) => [n.name.trim().toLowerCase(), n.id]),
  );
  for (const scent of scents) {
    const { id, details, group, maker, accord, top, heart, base, variants } =
      scent;
    for (const name of [top, heart, base]) {
      const key = name.toLowerCase();
      if (!notes.has(key)) {
        const id = fixtureId(namespace, "note-" + key);
        await tx.insert(t.notes).values({ id, name });
        notes.set(key, id);
      }
    }
    const note = (name: string) => [found(notes.get(name.toLowerCase()))];
    const fields = product.parse({
      ...details,
      brandId: found(
        current.brands.find((b) => b.slug === maker && !b.archived),
      ).id,
      collectionIds: [
        found(current.collections.find((c) => c.slug === group && !c.archived))
          .id,
      ],
      accordIds: [found(current.accords.find((a) => a.name === accord)).id],
      notes: { top: note(top), heart: note(heart), base: note(base) },
    });
    await saveProduct(tx, { ...fields, id, status: "PUBLISHED" });
    await tx
      .insert(t.variants)
      .values(variants.map((v) => ({ ...v, fragranceId: id })));
    await tx
      .insert(t.inventory)
      .values(variants.map((v) => ({ variantId: v.id })));
  }
  const catalog = await load(tx);
  return [...original, ...scents.map((s) => s.details.slug)].map((slug) => {
    const scent = found(
      catalog.fragrances.find(
        (f) => f.slug === slug && f.status === "PUBLISHED",
      ),
    );
    const brandName = found(
      catalog.brands.find((b) => b.id === scent.brandId && !b.archived),
    ).name;
    return [30, 50].map((size) => {
      const { id, sku, sizeMl, concentration, unitPrice } = found(
        catalog.variants.find(
          (v) =>
            v.fragranceId === scent.id &&
            v.sku === slug.toUpperCase() + "-" + size &&
            !v.archived,
        ),
      );
      return {
        variantId: id,
        fragranceId: scent.id,
        sku,
        brandName,
        fragranceName: scent.name,
        concentration,
        sizeMl,
        unitPrice,
      };
    });
  });
}
