type Purchased = { variantId: string; quantity: number; unitPrice: number };
export type UnitShare = {
  key: string;
  variantId: string;
  ordinal: number;
  net: number;
};
export const windowMs = 168 * 3600000;
export function withinWindow(start: Date, now: Date) {
  const elapsed = now.getTime() - start.getTime();
  return elapsed >= 0 && elapsed < windowMs;
}
export function allocateUnits({
  items,
  discount,
}: {
  items: Purchased[];
  discount: number;
}): UnitShare[] {
  const total = BigInt(
    items.reduce((n, line) => n + line.quantity * line.unitPrice, 0),
  );
  if (total <= 0n || discount < 0 || BigInt(discount) > total)
    throw Error("Invalid receipt");
  let remaining = discount;
  const units = [...items]
    .sort((a, b) => a.variantId.localeCompare(b.variantId))
    .flatMap(({ variantId, unitPrice, quantity }) => {
      const numerator = BigInt(discount) * BigInt(unitPrice);
      const share = Number(numerator / total);
      remaining -= share * quantity;
      return Array.from({ length: quantity }, (_, index) => ({
        variantId,
        ordinal: index + 1,
        key: variantId + ":" + (index + 1),
        net: unitPrice - share,
        remainder: numerator % total,
      }));
    });
  // Stable sort keeps the receipt order for tied fractional centavos.
  for (const unit of [...units]
    .sort((a, b) => Number(b.remainder - a.remainder))
    .slice(0, remaining))
    unit.net--;
  return units.map(({ key, variantId, ordinal, net }) => ({
    key,
    variantId,
    ordinal,
    net,
  }));
}
export function amountDue(
  units: UnitShare[],
  settled: ReadonlySet<string>,
  approved: ReadonlySet<string>,
  shipping: number,
) {
  const all = new Set([...settled, ...approved]);
  if (units.filter((u) => all.has(u.key)).length !== all.size)
    throw Error("Unknown receipt unit");
  const delivery =
    all.size === units.length && settled.size < units.length ? shipping : 0;
  return units.reduce(
    (n, u) => n + (approved.has(u.key) && !settled.has(u.key) ? u.net : 0),
    delivery,
  );
}
