"use client";

import { Icon } from "@/components/icon";
import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { z } from "zod";
import * as c from "@/contracts/catalog";
import { designs } from "@/scene/designs";
import { request, StoreError } from "@/features/commerce/request";

type Props = {
  section: keyof c.ManagedCatalog;
  data: c.ManagedCatalog;
  id: string;
};
type Fields = {
  name: string;
  slug: string;
  story: string;
  archived: boolean;
  brandId: string;
  status: string;
  family: string;
  intensity: string;
  imageKey: string;
  fragranceId: string;
  sku: string;
  concentration: string;
  sizeMl: number;
  price: string;
  lowStockThreshold: number;
  delta: number;
  reason: string;
};

const created = z.object({ id: c.id });

function Ordered({
  title,
  rows,
  selected,
}: {
  title: string;
  rows: c.Term[];
  selected: string[];
}) {
  const [ids, setIds] = useState(selected);
  return (
    <fieldset>
      <legend>{title}</legend>
      <div className="actions">
        {ids.map((id) => (
          <input key={id} type="hidden" name={title} value={id} />
        ))}
        {ids.map((id, i) => (
          <button
            key={id}
            type="button"
            onClick={() => setIds(ids.filter((value) => value !== id))}
          >
            <span className="sr-only">Remove item </span>
            {i + 1}. {rows.find((r) => r.id === id)?.name}{" "}
            <Icon name="close" size={14} />
          </button>
        ))}
        <select
          aria-label={"Add " + title}
          value=""
          disabled={ids.length >= 32}
          onChange={(event) => setIds([...ids, event.target.value])}
        >
          <option value="" disabled>
            Add {title}
          </option>
          {rows
            .filter((r) => !ids.includes(r.id))
            .map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
        </select>
      </div>
    </fieldset>
  );
}

const vocabulary = (values: readonly string[]) =>
  values.map((name) => ({ id: name, name }));

export function Editor({ section, data, id }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState("");
  const [unconfirmed, setUnconfirmed] = useState(false);
  const {
    register,
    handleSubmit,
    formState: { isSubmitting },
  } = useForm<Fields>();
  const busy = pending || isSubmitting;
  const product = data.fragrances.find((p) => p.id === id);
  const variant = data.variants.find((v) => v.id === id);
  const stock = data.inventory.find((v) => v.variantId === id);
  const reference = (
    section === "brands" ? data.brands : data.collections
  ).find((r) => r.id === id);
  const term = (section === "notes" ? data.notes : data.accords).find(
    (t) => t.id === id,
  );
  const record = product ?? reference ?? term;
  const editorial = product ?? reference;
  const vocabularyOnly = section === "notes" || section === "accords";
  const house = reference && "kind" in reference && reference.kind === "HOUSE";
  const protectedEntry =
    house ||
    (section === "collections" &&
      reference &&
      c.coreCollections.includes(reference.slug));

  async function send(path: string, method: string, body?: unknown) {
    if (unconfirmed) return;
    setMessage("");
    try {
      const result = await request("admin/" + path, z.unknown(), method, body);
      const base = "/admin/catalog?section=" + section;
      const next =
        method === "DELETE"
          ? base
          : !id
            ? base + "&id=" + created.parse(result).id
            : null;
      setMessage("Saved.");
      startTransition(() => {
        if (next) router.replace(next + "#edit");
        router.refresh();
      });
    } catch (error) {
      if (error instanceof StoreError && error.status < 500) {
        const fields = Object.entries(error.detail?.fields ?? {}).map(
          ([field, messages]) => field + " — " + messages.join(" "),
        );
        setMessage([error.message, ...fields].join(" "));
        return;
      }
      setUnconfirmed(section === "inventory");
      setMessage(
        "Save unconfirmed. Refresh and check the latest record before retrying.",
      );
    }
  }

  const save = handleSubmit(async (values, event) => {
    const form = event?.target;
    if (!(form instanceof HTMLFormElement)) return;
    const input = new FormData(form);
    const list = (title: string) => input.getAll(title).map(String);
    const action =
      event?.nativeEvent instanceof SubmitEvent
        ? event.nativeEvent.submitter?.getAttribute("value")
        : null;
    const path = section + (id ? "/" + id : "");
    const method = id ? "PATCH" : "POST";
    if (section === "inventory" && stock) {
      if (action === "adjust") {
        if (
          !values.reason?.trim() ||
          !Number.isInteger(values.delta) ||
          !values.delta
        ) {
          setMessage("Enter a nonzero quantity and a reason.");
          return;
        }
        return send(path + "/adjustments", "POST", {
          delta: values.delta,
          expectedOnHand: stock.onHand,
          reason: values.reason,
        });
      }
      return send(path, "PATCH", {
        lowStockThreshold: values.lowStockThreshold,
      });
    }
    if (section === "variants") {
      const item = {
        sizeMl: values.sizeMl,
        concentration: values.concentration,
        unitPrice: c.centavos(values.price),
      };
      return variant
        ? send(path, method, { ...item, archived: values.archived })
        : send("fragrances/" + values.fragranceId + "/variants", method, {
            ...item,
            sku: values.sku,
          });
    }
    if (vocabularyOnly) {
      if (action === "remove") {
        if (window.confirm("Delete this unused term?"))
          return send(path, "DELETE");
        return;
      }
      return send(path, method, { name: values.name });
    }
    const text = { name: values.name, slug: values.slug, story: values.story };
    if (section !== "fragrances")
      return send(path, method, {
        ...text,
        ...(id && !protectedEntry ? { archived: values.archived } : {}),
      });
    return send(path, method, {
      ...text,
      brandId: values.brandId,
      imageKey: values.imageKey,
      family: values.family,
      intensity: values.intensity,
      collectionIds: list("Collections"),
      accordIds: list("Accords"),
      moods: list("Moods"),
      occasions: list("Occasions"),
      notes: {
        top: list("Top notes"),
        heart: list("Heart notes"),
        base: list("Base notes"),
      },
      ...(id ? { status: values.status } : {}),
    });
  });

  function choice(
    title: string,
    key: keyof Fields,
    options: readonly string[],
    initial?: string,
  ) {
    return (
      <label>
        {title}
        <select {...register(key)} defaultValue={initial} required>
          {options.map((value) => (
            <option key={value}>{value}</option>
          ))}
        </select>
      </label>
    );
  }
  function archive(checked: boolean) {
    return (
      <label className="tick">
        <input
          type="checkbox"
          {...register("archived")}
          defaultChecked={checked}
        />{" "}
        Archived
      </label>
    );
  }

  if (section === "inventory" && !stock)
    return <p>Choose a SKU to view its balance and stock history.</p>;
  return (
    <>
      <h2>
        {section === "inventory"
          ? stock?.sku
          : id
            ? "Edit record"
            : "New record"}
      </h2>
      <form onSubmit={save}>
        <fieldset className="editor" aria-busy={busy} disabled={unconfirmed}>
          {section === "inventory" && stock ? (
            <>
              <p>
                {stock.onHand} on hand{stock.low && " · Low stock"}
              </p>
              <label>
                Low stock threshold
                <input
                  type="number"
                  min="0"
                  max="1000000"
                  required
                  defaultValue={stock.lowStockThreshold}
                  {...register("lowStockThreshold", { valueAsNumber: true })}
                />
              </label>
              <button disabled={busy} value="threshold" className="primary">
                Save threshold
              </button>
              <h3>Adjust stock</h3>
              <label>
                Units to add or subtract
                <input
                  type="number"
                  min="-1000000"
                  max="1000000"
                  placeholder="e.g. 5 or -2"
                  {...register("delta", { valueAsNumber: true })}
                />
              </label>
              <label>
                Reason
                <input maxLength={240} {...register("reason")} />
              </label>
              <button disabled={busy} className="primary" value="adjust">
                Record adjustment
              </button>
            </>
          ) : section === "variants" ? (
            <>
              {variant ? (
                <p>
                  {
                    data.fragrances.find((f) => f.id === variant.fragranceId)
                      ?.name
                  }{" "}
                  · {variant.sku}
                </p>
              ) : (
                <>
                  <label>
                    Fragrance
                    <select
                      required
                      {...register("fragranceId")}
                      defaultValue=""
                    >
                      <option value="" disabled>
                        Choose a fragrance
                      </option>
                      {data.fragrances.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.name} · {f.slug}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    SKU
                    <input
                      required
                      pattern={"[A-Z0-9\\-]{3,48}"}
                      title="3–48 uppercase letters, digits or hyphens"
                      {...register("sku")}
                    />
                  </label>
                </>
              )}
              {choice(
                "Concentration",
                "concentration",
                c.concentrations,
                variant?.concentration,
              )}
              <label>
                Size (ml)
                <input
                  type="number"
                  min="1"
                  max="1000"
                  required
                  defaultValue={variant?.sizeMl}
                  {...register("sizeMl", { valueAsNumber: true })}
                />
              </label>
              <label>
                Price (₱)
                <input
                  required
                  inputMode="decimal"
                  pattern="[0-9]{1,7}([.][0-9]{1,2})?"
                  title="Pesos with up to two decimal places"
                  defaultValue={variant && (variant.unitPrice / 100).toFixed(2)}
                  {...register("price")}
                />
              </label>
              {variant && archive(variant.archived)}
              {variant && (
                <Link href={"?section=inventory&id=" + id}>
                  Manage inventory <Icon name="next" size={16} />
                </Link>
              )}
            </>
          ) : (
            <>
              <label className="name-field">
                Name
                <input
                  required
                  readOnly={!!house}
                  maxLength={100}
                  defaultValue={record?.name}
                  {...register("name")}
                />
              </label>
              {!vocabularyOnly && (
                <>
                  <label className="slug-field">
                    Slug
                    <input
                      required
                      readOnly={!!protectedEntry}
                      pattern="[a-z0-9]+(-[a-z0-9]+)*"
                      maxLength={80}
                      defaultValue={editorial?.slug}
                      {...register("slug")}
                    />
                  </label>
                  <label>
                    Story
                    <textarea
                      required
                      maxLength={2000}
                      rows={4}
                      defaultValue={editorial?.story}
                      {...register("story")}
                    />
                  </label>
                  {reference && !protectedEntry && archive(reference.archived)}
                </>
              )}
              {section === "fragrances" && (
                <>
                  <label>
                    House
                    <select
                      required
                      defaultValue={product?.brandId}
                      {...register("brandId")}
                    >
                      {data.brands.map((b) => (
                        <option value={b.id} key={b.id}>
                          {b.name}
                          {b.archived && " (archived)"}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="fields">
                    <label>
                      Bottle
                      <select
                        {...register("imageKey")}
                        defaultValue={product?.imageKey}
                        required
                      >
                        {c.images.map((key) => (
                          <option key={key} value={key}>
                            {designs[key].name} · {designs[key].house}
                          </option>
                        ))}
                      </select>
                    </label>
                    {choice("Family", "family", c.families, product?.family)}
                    {choice(
                      "Intensity",
                      "intensity",
                      c.intensities,
                      product?.intensity,
                    )}
                  </div>
                  <p className="text-sm text-silver">Add in display order.</p>
                  <Ordered
                    title="Collections"
                    selected={product?.collectionIds ?? []}
                    rows={data.collections.map((r) => ({
                      id: r.id,
                      name: r.name + (r.archived ? " (archived)" : ""),
                    }))}
                  />
                  <Ordered
                    title="Top notes"
                    selected={product?.notes.top ?? []}
                    rows={data.notes}
                  />
                  <Ordered
                    title="Heart notes"
                    selected={product?.notes.heart ?? []}
                    rows={data.notes}
                  />
                  <Ordered
                    title="Base notes"
                    selected={product?.notes.base ?? []}
                    rows={data.notes}
                  />
                  <Ordered
                    title="Accords"
                    selected={product?.accordIds ?? []}
                    rows={data.accords}
                  />
                  <Ordered
                    title="Moods"
                    selected={product?.moods ?? []}
                    rows={vocabulary(c.moods)}
                  />
                  <Ordered
                    title="Occasions"
                    selected={product?.occasions ?? []}
                    rows={vocabulary(c.occasions)}
                  />
                  {product ? (
                    choice(
                      "Publication",
                      "status",
                      product.status === "ARCHIVED"
                        ? ["ARCHIVED", "DRAFT"]
                        : c.statuses,
                      product.status,
                    )
                  ) : (
                    <p>
                      Save as a draft, then create a variant and receive
                      inventory before publishing.
                    </p>
                  )}
                  {product && (
                    <Link href="?section=variants">
                      Manage variants <Icon name="next" size={16} />
                    </Link>
                  )}
                </>
              )}
            </>
          )}
          {section !== "inventory" && (
            <button disabled={busy} className="primary" value="save">
              {id ? "Save changes" : "Create record"}
            </button>
          )}
          {vocabularyOnly && id && (
            <button disabled={busy} value="remove">
              Delete unused term
            </button>
          )}
        </fieldset>
        <p role="status">{busy ? "Saving…" : message}</p>
        {unconfirmed && (
          <button
            type="button"
            onClick={() =>
              window.location.replace(
                "/admin/catalog?section=inventory&id=" + id,
              )
            }
          >
            Refresh inventory
          </button>
        )}
      </form>
    </>
  );
}
