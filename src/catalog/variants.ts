import type { PublicVariant } from "../contracts/catalog";

export function selectVariant(
  eligible: PublicVariant[],
  sku?: string | string[],
) {
  const variants = eligible.toSorted(
    (a, b) => a.unitPrice - b.unitPrice || a.id.localeCompare(b.id),
  );
  const cheapest = variants.at(0);
  if (!cheapest) return;
  const selected =
    sku === undefined
      ? (variants.find((v) => v.available) ?? cheapest)
      : variants.find((v) => v.sku === sku);
  return { variants, fromPrice: cheapest.unitPrice, selected };
}
