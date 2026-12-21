"use client";

import Link from "next/link";
import { useState } from "react";
import { Icon } from "@/components/icon";
import {
  intensities,
  moods,
  occasions,
  pesos,
  stages,
  type FinderInput,
} from "@/contracts/catalog";
import { Buy } from "@/features/commerce/cart";
import type { comparisonCatalog } from "@/server/modules/commerce/shopping";
import { bottle, compare, defaultBottle } from "./comparison-model";
import { choose, useShortlist } from "./shortlist";
import { BottleStill } from "./flacon";

type Catalog = Awaited<ReturnType<typeof comparisonCatalog>>;
type Fragrance = Catalog[number];
const filters = ["All notes", "Shared", "Unique"] as const;
const labels = {
  EVERYDAY: "Every day",
  WORK: "Work",
  EVENING: "Evening",
  SPECIAL: "Special occasion",
  BRIGHT: "Bright",
  CALM: "Calm",
  CONFIDENT: "Confident",
  MYSTERIOUS: "Mysterious",
};

function Picker({
  options,
  replace,
  compact = false,
}: {
  options: Catalog;
  replace?: Pick<Fragrance, "id" | "name">;
  compact?: boolean;
}) {
  if (!options.length) return null;
  const label = replace ? "Replace " + replace.name : "Add fragrance";
  return (
    <label className="pick-scent" title={label}>
      <Icon name={replace ? "swap" : "plus"} size={18} />
      {!compact && (replace ? "Replace" : label)}
      <select
        aria-label={label}
        value=""
        onChange={(e) => {
          const p = options.find((item) => item.id === e.target.value);
          if (!p) return;
          const pick = defaultBottle(p);
          if (pick) choose(pick, replace?.id);
        }}
      >
        <option value="" disabled>
          {label}
        </option>
        {options.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name} · {p.brand.name}
          </option>
        ))}
      </select>
    </label>
  );
}

function Profile({
  item,
  shared,
  filter,
}: {
  item: Fragrance;
  shared: Set<string>;
  filter: (typeof filters)[number];
}) {
  return (
    <>
      <div className="strength">
        {item.family.toLowerCase()} · {item.intensity.toLowerCase()}
        <div aria-hidden="true">
          {intensities.map((level, i) => (
            <i
              key={level}
              data-lit={i <= intensities.indexOf(item.intensity)}
            />
          ))}
        </div>
      </div>
      {stages.map((stage) => {
        const notes = item.notes[stage].filter(
          (note) =>
            filter === "All notes" ||
            shared.has(note.id) === (filter === "Shared"),
        );
        return (
          <div key={stage} className={"note-tier " + stage}>
            <small>{stage}</small>
            {notes.length
              ? notes.map((note) => (
                  <span key={note.id}>
                    {shared.has(note.id) && (
                      <>
                        <Icon name="star" size={12} />
                        <span className="sr-only">Shared note </span>
                      </>
                    )}
                    {note.name}
                  </span>
                ))
              : "—"}
          </div>
        );
      })}
      <div>
        <small>Accords</small>
        {item.accords.map((a) => a.name).join(" · ")}
      </div>
      <div>
        <small>Collection</small>
        {item.collections.map((c) => c.name).join(" · ")}
      </div>
      <div>
        <small>Mood</small>
        {item.moods.map((m) => labels[m]).join(" · ")}
      </div>
      <div>
        <small>Occasion</small>
        {item.occasions.map((o) => labels[o]).join(" · ")}
      </div>
    </>
  );
}

export function Comparison({
  catalog,
  shop,
}: {
  catalog: Catalog;
  shop: boolean;
}) {
  const items = useShortlist();
  const [filter, setFilter] = useState<(typeof filters)[number]>("All notes");
  const [occasion, setOccasion] = useState<FinderInput["occasion"]>();
  const [mood, setMood] = useState<FinderInput["mood"]>();
  const { options, columns, missing, canAdd, multiple, shared, match } =
    compare(items ?? [], catalog, { occasion, mood });
  return (
    <>
      <div className="compare-heading">
        <h1>
          Compare <em>fragrances</em>
        </h1>
        {items && canAdd && <Picker options={options} />}
      </div>
      {!items ? (
        <p role="status">Loading your selection…</p>
      ) : (
        !items.length && (
          <p className="lead">
            Choose up to three fragrances here or{" "}
            <Link className="underline" href="/fragrances">
              browse the collection
            </Link>
            .
          </p>
        )
      )}
      {missing.map((p, i) => (
        <div
          key={p.id}
          className="flex flex-wrap items-center justify-center gap-3 py-2"
        >
          <p role="status">A fragrance is no longer available.</p>
          <Picker
            options={options}
            replace={{ id: p.id, name: "unavailable fragrance " + (i + 1) }}
          />
          <button
            className="min-h-11 underline"
            aria-label={
              missing.length > 1
                ? "Remove from comparison · unavailable fragrance " + (i + 1)
                : undefined
            }
            onClick={() => choose(undefined, p.id)}
          >
            Remove from comparison
          </button>
        </div>
      ))}
      {!!columns.length && (
        <div className="compare-grid" data-count={columns.length}>
          {columns.map(({ item, selected }) => {
            const path =
              "/fragrances/" + item.slug + "?sku=" + (selected?.sku ?? "");
            return (
              <section
                className={"compare-column " + item.imageKey}
                key={item.id}
                aria-label={item.name}
              >
                <div className="compare-image">
                  <div className="compare-edit">
                    <Picker options={options} replace={item} compact />
                    <button
                      className="icon-link ml-auto"
                      title="Remove"
                      aria-label={"Remove " + item.name}
                      onClick={() => choose(undefined, item.id)}
                    >
                      <Icon name="close" size={18} />
                    </button>
                  </div>
                  <Link href={path} aria-label={"View " + item.name}>
                    <BottleStill
                      name={item.name}
                      maker={item.brand.name}
                      finish={item.imageKey}
                    />
                  </Link>
                </div>
                <p className="maker">{item.brand.name}</p>
                <h2>
                  <Link href={path}>{item.name}</Link>
                </h2>
                <div className="rating">
                  {item.averageRating === null ? (
                    "No reviews yet"
                  ) : (
                    <>
                      <Icon name="rating" size={15} />
                      {item.averageRating.toFixed(1)} · {item.ratingCount}{" "}
                      {item.ratingCount === 1 ? "review" : "reviews"}
                    </>
                  )}
                </div>
                <select
                  aria-label={"Size and concentration for " + item.name}
                  value={selected?.sku ?? ""}
                  onChange={(e) =>
                    choose(bottle(item, e.target.value), item.id)
                  }
                >
                  {!selected && (
                    <option value="" disabled>
                      Choose a size
                    </option>
                  )}
                  {item.variants.map((v) => (
                    <option key={v.id} value={v.sku}>
                      {v.sizeMl} ml · {v.concentration}
                      {!v.available && v !== selected && " · Sold out"}
                    </option>
                  ))}
                </select>
                <div className="compare-price" aria-live="polite">
                  {selected ? (
                    <>
                      {pesos(selected.unitPrice)}
                      <span>
                        {selected.available ? "In stock" : "Sold out"}
                      </span>
                    </>
                  ) : (
                    "Bottle unavailable. Choose a size."
                  )}
                </div>
                {shop && (
                  <Buy
                    name={item.name}
                    key={selected?.id}
                    variant={selected}
                    fragranceId={item.id}
                    returnTo="/compare"
                    saved={item.saved}
                  />
                )}
              </section>
            );
          })}
        </div>
      )}
      {multiple && (
        <div className="compare-tools">
          <h2>Scent profiles</h2>
          <div role="group" aria-label="Scent profile">
            {filters.map((value) => (
              <button
                key={value}
                aria-pressed={value === filter}
                onClick={() => setFilter(value)}
              >
                {value}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <Icon name="star" size={14} />
            {shared.size ? "Shared across fragrances" : "No shared notes"}
          </div>
        </div>
      )}
      {!!columns.length && (
        <div className="compare-grid" data-count={columns.length}>
          {columns.map(({ item }) => (
            <div
              className={"compare-column scent-profile " + item.imageKey}
              key={item.id}
              role="group"
              aria-label={item.name + " notes"}
            >
              <h3>{item.name}</h3>
              <Profile
                item={item}
                shared={shared}
                filter={multiple ? filter : "All notes"}
              />
            </div>
          ))}
        </div>
      )}
      {multiple && (
        <section className="match-guide">
          <h2>Which suits you?</h2>
          <div className="flex gap-3">
            <select
              aria-label="Occasion"
              value={occasion ?? ""}
              onChange={(e) =>
                setOccasion(occasions.find((value) => value === e.target.value))
              }
            >
              <option value="">Any occasion</option>
              {occasions.map((value) => (
                <option key={value} value={value}>
                  {labels[value]}
                </option>
              ))}
            </select>
            <select
              aria-label="Mood"
              value={mood ?? ""}
              onChange={(e) =>
                setMood(moods.find((value) => value === e.target.value))
              }
            >
              <option value="">Any mood</option>
              {moods.map((value) => (
                <option key={value} value={value}>
                  {labels[value]}
                </option>
              ))}
            </select>
          </div>
          <p role="status">
            {occasion || mood ? (
              match ? (
                <>
                  <strong>{match.fragrance.name}</strong> ·{" "}
                  {match.reasons.join(" · ")}
                </>
              ) : (
                "No selected bottle in stock matches these preferences."
              )
            ) : (
              "Pick an occasion or mood for a recommendation."
            )}
          </p>
        </section>
      )}
      {!!columns.length && (
        <Link
          className="inline-flex min-h-11 items-center gap-2 text-sand"
          href="/fragrances"
        >
          <Icon name="back" size={17} />
          All fragrances
        </Link>
      )}
    </>
  );
}
