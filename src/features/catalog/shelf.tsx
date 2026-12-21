import Link from "next/link";
import { notFound } from "next/navigation";
import { centavos, coreCollections, filters } from "@/contracts/catalog";
import { search } from "@/server/modules/catalog/model";
import { readStore } from "@/server/modules/catalog/service";
import { Icon } from "@/components/icon";
import { ProductCard } from "./product-card";
import { CompareButton } from "./compare-button";
import { Sort } from "./sort";
import { Pages } from "@/features/commerce/shared";

type Parameters = Record<string, string | string[] | undefined>;
type Option = string | number | { value: string; name: string };

export async function Shelf({
  params,
  group,
  slug,
}: {
  params: Parameters;
  group?: "brands" | "collections";
  slug?: string;
}) {
  const store = await readStore();
  const feature = group && store[group].find((item) => item.slug === slug);
  if (group && !feature) notFound();
  const base = group ? "/" + group + "/" + slug : "/fragrances";
  const query: Parameters = { ...params };
  for (const key of ["min", "max"]) {
    const php = query[key + "Php"];
    if (typeof php === "string") {
      if (php) query[key + "Price"] = String(centavos(php));
      delete query[key + "Php"];
    }
  }
  if (group === "brands") query.brand = slug;
  if (group === "collections") query.collection = slug;
  const parsed = filters.safeParse(
    Object.fromEntries(Object.entries(query).filter(([, v]) => v !== "")),
  );
  if (!parsed.success)
    return (
      <section className="catalog">
        <h1>Check your filters</h1>
        <p>Use valid options and a minimum price no higher than the maximum.</p>
        <Link href={base}>Clear filters</Link>
      </section>
    );
  const filter = parsed.data;
  const { data, meta } = search(store.products, filter);
  const { facets, brands, collections } = store;
  function select(label: string, key: keyof typeof filter, options: Option[]) {
    return (
      <label>
        {label}
        <select name={key} defaultValue={String(filter[key] ?? "")}>
          <option value="">All</option>
          {options.map((o) => {
            const value = typeof o === "object" ? o.value : o;
            return (
              <option key={value} value={value}>
                {typeof o === "object" ? o.name : o}
              </option>
            );
          })}
        </select>
      </label>
    );
  }
  const active = Object.entries(params).filter(
    ([key, value]) => !!value && !["page", "pageSize", "sort"].includes(key),
  );
  const pageFilters: Record<string, string> = {};
  for (const [key, value] of Object.entries(params)) {
    if (typeof value === "string" && value) pageFilters[key] = value;
  }
  return (
    <section className="catalog browse">
      <div className="browse-heading">
        <h1>{feature?.name ?? "Fragrances"}</h1>
        <div className="collections">
          <Link href="/fragrances" aria-current={!group ? "page" : undefined}>
            All
          </Link>
          {[...collections]
            .sort((a, b) => {
              const order = (s: string) =>
                coreCollections.includes(s) ? coreCollections.indexOf(s) : 3;
              return order(a.slug) - order(b.slug);
            })
            .map((c) => (
              <Link
                key={c.id}
                href={"/collections/" + c.slug}
                aria-current={
                  group === "collections" && slug === c.slug
                    ? "page"
                    : undefined
                }
              >
                {c.name}
              </Link>
            ))}
        </div>
      </div>
      {feature && <p className="lead">{feature.story}</p>}
      <form
        className="browse-tools"
        action={base}
        method="get"
        key={JSON.stringify(filter)}
      >
        <div className="query">
          <button className="icon-link" title="Search" aria-label="Search">
            <Icon name="search" size={19} />
          </button>
          <input
            aria-label="Search fragrances or houses"
            type="search"
            name="q"
            maxLength={100}
            placeholder="Search"
            defaultValue={filter.q}
          />
        </div>
        <Sort value={filter.sort} />
        <details>
          <summary>
            <Icon name="filter" size={18} /> Filters
            {active.length > 0 && " (" + active.length + ")"}
          </summary>
          <div className="fields">
            {group !== "brands" &&
              select(
                "House",
                "brand",
                brands.map((b) => ({ value: b.slug, name: b.name })),
              )}
            {group !== "collections" &&
              select(
                "Collection",
                "collection",
                collections.map((c) => ({ value: c.slug, name: c.name })),
              )}
            {select("Family", "family", facets.families)}
            {select("Intensity", "intensity", facets.intensities)}
            {select(
              "Note",
              "noteId",
              facets.notes.map((t) => ({ value: t.id, name: t.name })),
            )}
            {select(
              "Accord",
              "accordId",
              facets.accords.map((t) => ({ value: t.id, name: t.name })),
            )}
            {select("Concentration", "concentration", facets.concentrations)}
            {select("Size (ml)", "sizeMl", facets.sizesMl)}
            {select("Availability", "inStock", [
              { value: "true", name: "In stock" },
              { value: "false", name: "Sold out" },
            ])}
            <label>
              Minimum ₱
              <input
                type="number"
                name="minPhp"
                step="0.01"
                min="0"
                max="1000000"
                defaultValue={
                  filter.minPrice === undefined ? "" : filter.minPrice / 100
                }
              />
            </label>
            <label>
              Maximum ₱
              <input
                type="number"
                name="maxPhp"
                step="0.01"
                min="0"
                max="1000000"
                defaultValue={
                  filter.maxPrice === undefined ? "" : filter.maxPrice / 100
                }
              />
            </label>
            <label>
              Per page
              <select name="pageSize" defaultValue={filter.pageSize}>
                {[...new Set([4, 12, 20, 50, filter.pageSize])].map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            </label>
          </div>
          <div className="actions">
            <button className="primary">
              Apply filters
              <Icon name="next" size={18} />
            </button>
            <Link href={base}>Clear filters</Link>
          </div>
        </details>
      </form>
      <div className="result-count">
        <span>
          {meta.total} {meta.total === 1 ? "fragrance" : "fragrances"}
        </span>
        {(active.length > 0 || filter.page > 1 || filter.sort !== "newest") && (
          <Link href={base}>Reset</Link>
        )}
      </div>
      {!data.length && (
        <p className="lead">
          No fragrances on this page.{" "}
          <Link className="underline" href="/fragrances">
            See all fragrances
          </Link>
        </p>
      )}
      <div className="shelf">
        {data.map(({ card, variant }) => (
          <div className="compare-card" key={card.id}>
            <ProductCard item={card} variant={variant} />
            <CompareButton item={card} sku={variant.sku} />
          </div>
        ))}
      </div>
      <Pages meta={meta} filters={pageFilters} />
      {brands.length > 0 && (
        <div className="editions">
          <span>Houses</span>
          {brands.map((b) => (
            <Link href={"/brands/" + b.slug} key={b.id}>
              {b.name}
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}
