import { z } from "zod";
import {
  card,
  variant,
  type Card,
  type Detail,
  type FinderInput,
} from "@/contracts/catalog";
import { recommend } from "@/catalog/finder";
import { selectVariant } from "@/catalog/variants";

const capacity = 3;
const pick = card
  .pick({ id: true, name: true, imageKey: true })
  .extend({ sku: variant.shape.sku });
export type Picked = z.infer<typeof pick>;
export const shortlist = z
  .array(pick)
  .max(capacity)
  .refine(
    (items) => new Set(items.map((item) => item.id)).size === items.length,
  );

export function bottle({ id, name, imageKey }: Card, sku: string): Picked {
  return { id, name, imageKey, sku };
}

export function actionFor(items: Picked[], id: string, sku: string) {
  const selected = items.find((p) => p.id === id);
  if (selected) return selected.sku === sku ? "remove" : "update";
  return items.length === capacity ? "replace" : "add";
}

export function change(items: Picked[], next?: Picked, replaceId?: string) {
  const index = items.findIndex((item) => item.id === (replaceId ?? next?.id));
  if (index < 0 && (replaceId || !next)) return items;
  const changed = items.toSpliced(
    index < 0 ? items.length : index,
    index < 0 ? 0 : 1,
    ...(next ? [next] : []),
  );
  return shortlist.safeParse(changed).data ?? items;
}

export function compare<T extends Detail>(
  items: Picked[],
  catalog: T[],
  { occasion, mood }: Pick<FinderInput, "occasion" | "mood">,
) {
  const missing: Picked[] = [];
  const columns = items.flatMap((p) => {
    const item = catalog.find((c) => c.id === p.id);
    if (!item) {
      missing.push(p);
      return [];
    }
    return [{ item, selected: selectVariant(item.variants, p.sku)?.selected }];
  });
  const options = catalog
    .filter((p) => !items.some((item) => item.id === p.id))
    .sort((a, b) => a.name.localeCompare(b.name));
  const seen = new Set<string>();
  const shared = new Set<string>();
  for (const { item } of columns) {
    const ids = new Set(
      Object.values(item.notes)
        .flat()
        .map((note) => note.id),
    );
    for (const id of ids) {
      if (seen.has(id)) shared.add(id);
      seen.add(id);
    }
  }
  const multiple = columns.length > 1;
  const [best] =
    multiple && (occasion || mood)
      ? recommend(
          columns.flatMap(({ item, selected }) =>
            selected ? [{ ...item, variants: [selected] }] : [],
          ),
          { occasion, mood },
        )
      : [];
  return {
    columns,
    missing,
    options,
    canAdd: items.length < capacity,
    shared,
    multiple,
    match: best?.score ? best : undefined,
  };
}

export function defaultBottle(item: Detail) {
  const selected = selectVariant(item.variants)?.selected;
  if (selected) return bottle(item, selected.sku);
}
