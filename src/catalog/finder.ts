import type { Detail, FinderInput, Match } from "../contracts/catalog";
import { selectVariant } from "./variants";

type Ranked = Pick<Match, "score" | "variant" | "fragrance">;

function byRelevance(a: Ranked, b: Ranked) {
  return (
    b.score - a.score ||
    a.variant.unitPrice - b.variant.unitPrice ||
    a.fragrance.id.localeCompare(b.fragrance.id)
  );
}

export function recommend(products: Detail[], answers: FinderInput): Match[] {
  const matches: Match[] = [];
  for (const p of products) {
    const variant = selectVariant(
      p.variants.filter(
        (v) => v.available && v.unitPrice <= (answers.maxPrice ?? Infinity),
      ),
    )?.selected;
    if (!variant) continue;
    const { id, name, slug, imageKey, brand, family, intensity } = p;
    const reasons: string[] = [];
    let score = 0;
    if (answers.family === family) {
      score += 3;
      reasons.push(family.toLowerCase() + " family");
    }
    if (answers.mood && p.moods.includes(answers.mood)) {
      score += 2;
      reasons.push(answers.mood.toLowerCase() + " mood");
    }
    if (answers.occasion && p.occasions.includes(answers.occasion)) {
      score += 2;
      const labels = {
        WORK: "work",
        EVERYDAY: "everyday wear",
        EVENING: "evenings",
        SPECIAL: "special occasions",
      };
      reasons.push("suited to " + labels[answers.occasion]);
    }
    if (answers.intensity === intensity) {
      score += 1;
      reasons.push(intensity.toLowerCase() + " intensity");
    }
    if (!score) reasons.push("Selected by price and availability");
    matches.push({
      fragrance: {
        id,
        name,
        slug,
        imageKey,
        brand,
        family,
        intensity,
        fromPrice: variant.unitPrice,
        available: true,
      },
      variant,
      score,
      reasons,
    });
  }
  return matches.sort(byRelevance).slice(0, 3);
}

function notesOf(item: Detail) {
  return new Map(
    Object.values(item.notes)
      .flat()
      .map((note) => [note.id, note]),
  );
}

function belongsTo(item: Detail, slug: string) {
  return item.collections.some((collection) => collection.slug === slug);
}

export function relatedFragrances(source: Detail, products: Detail[]) {
  const notes = notesOf(source);
  const accords = new Set(source.accords.map((accord) => accord.id));
  const ranked = products
    .flatMap((fragrance) => {
      if (fragrance.id === source.id) return [];
      const variant = selectVariant(
        fragrance.variants.filter((v) => v.available),
      )?.selected;
      if (!variant) return [];

      const sharedNotes = [...notesOf(fragrance).values()].filter((note) =>
        notes.has(note.id),
      );
      const sharedAccords = fragrance.accords.filter((accord) =>
        accords.has(accord.id),
      );
      const sameFamily = fragrance.family === source.family;
      const score =
        3 * sharedNotes.length +
        2 * sharedAccords.length +
        (sameFamily ? 3 : 0) +
        (source.intensity === fragrance.intensity ? 1 : 0);
      let reason = "";
      if (sharedNotes.length) reason = "Shared note · " + sharedNotes[0].name;
      else if (sharedAccords.length)
        reason = "Shared accord · " + sharedAccords[0].name;
      else if (sameFamily)
        reason = "Same " + fragrance.family.toLowerCase() + " family";
      return [{ fragrance, variant, score, reason }];
    })
    .sort(byRelevance);

  const companions: (Ranked & { kind: "hemera" | "nox"; reason: string })[] =
    [];
  for (const [kind, opposite] of [
    ["hemera", "nox"],
    ["nox", "hemera"],
  ] as const) {
    if (
      belongsTo(source, kind) ||
      !(belongsTo(source, opposite) || belongsTo(source, "eternal"))
    )
      continue;
    const match = ranked.find(
      ({ fragrance }) =>
        belongsTo(fragrance, kind) && !belongsTo(fragrance, opposite),
    );
    if (match) {
      const { family, intensity } = match.fragrance;
      companions.push({
        ...match,
        kind,
        reason:
          match.reason ||
          family.toLowerCase() + " · " + intensity.toLowerCase() + " intensity",
      });
    }
  }
  const similar = ranked
    .filter(
      (m) =>
        m.reason && !companions.some((c) => c.fragrance.id === m.fragrance.id),
    )
    .slice(0, 3 - companions.length)
    .map((m) => ({ ...m, kind: "similar" as const }));
  return [...similar, ...companions];
}
