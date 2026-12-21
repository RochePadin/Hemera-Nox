import { Icon } from "@/components/icon";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePage } from "@/server/auth/page";
import { can } from "@/contracts/access";
import {
  manageStore,
  movementPage,
  stockOverview,
} from "@/server/modules/catalog/service";
import { Editor } from "@/features/catalog/editor";
import { pageQuery, pesos } from "@/contracts/catalog";

export const metadata = { title: "Catalog and inventory" };
const sections = [
  "fragrances",
  "variants",
  "inventory",
  "brands",
  "collections",
  "notes",
  "accords",
] as const;
type Query = Record<string, string | string[] | undefined>;

export default async function CatalogAdmin({
  searchParams,
}: {
  searchParams: Promise<Query>;
}) {
  const actor = await requirePage("ADMIN");
  const params = await searchParams;
  const full = can(actor.adminProfile, "catalog");
  if (!full && params.section && params.section !== "inventory") notFound();
  const section = full
    ? (sections.find((s) => s === params.section) ?? "fragrances")
    : "inventory";
  const stockOnly = full ? null : (await stockOverview(actor)).inventory;
  const data = stockOnly
    ? {
        inventory: stockOnly,
        variants: [],
        fragrances: [],
        brands: [],
        collections: [],
        notes: [],
        accords: [],
      }
    : await manageStore(actor);
  const id = typeof params.id === "string" ? params.id : "";
  const stock = data.inventory.find((row) => row.variantId === id);
  const base = "/admin/catalog?section=" + section;
  const rows = data[section];
  const editing =
    !id || rows.some((row) => ("id" in row ? row.id : row.variantId) === id);
  const page = { page: params.page };
  if (!editing || !pageQuery.safeParse(page).success) notFound();
  const history =
    section === "inventory" && stock
      ? await movementPage(actor, id, page)
      : null;
  const archived = new Set(
    stockOnly
      ? stockOnly.filter((v) => v.archived).map((v) => v.variantId)
      : data.variants.filter((v) => v.archived).map((v) => v.id),
  );
  const low = data.inventory.filter(
    (row) => row.low && !archived.has(row.variantId),
  ).length;
  return (
    <section className="catalog desk">
      <h1>{full ? "Catalog studio" : "Inventory"}</h1>
      <p className="text-sm text-silver">
        {full && (
          <>
            {data.fragrances.filter((p) => p.status === "PUBLISHED").length}{" "}
            published &middot;{" "}
          </>
        )}
        {data.inventory.length} {data.inventory.length === 1 ? "SKU" : "SKUs"} ·{" "}
        {low} low stock
      </p>
      {full && (
        <div className="editions">
          {sections.map((s) => (
            <Link
              key={s}
              href={"?section=" + s}
              aria-current={section === s ? "page" : undefined}
            >
              {s}
            </Link>
          ))}
        </div>
      )}
      <div className="workbench">
        <div className="index-panel">
          <div className="flex items-center justify-between">
            <h2>{section}</h2>
            {section !== "inventory" && (
              <Link
                className="inline-flex items-center gap-1 text-sand min-h-11"
                href={base + "#edit"}
              >
                <Icon name="plus" size={17} />
                New
              </Link>
            )}
          </div>
          <div className="records">
            {rows.length === 0 && <p>No records yet.</p>}
            {rows.map((row) => {
              const key = "id" in row ? row.id : row.variantId;
              const status =
                "onHand" in row
                  ? archived.has(key)
                    ? "Archived"
                    : row.onHand + (row.low ? " · Low" : " in stock")
                  : "status" in row
                    ? row.status
                    : "archived" in row && row.archived
                      ? "Archived"
                      : "unitPrice" in row
                        ? pesos(row.unitPrice)
                        : "";
              return (
                <Link
                  key={key}
                  aria-current={id === key ? "true" : undefined}
                  href={base + "&id=" + key + "#edit"}
                >
                  <span>{"name" in row ? row.name : row.sku}</span>
                  {status && <small>{status}</small>}
                </Link>
              );
            })}
          </div>
        </div>
        <div id="edit" tabIndex={-1}>
          <Editor
            key={section + id + stock?.onHand}
            data={data}
            section={section}
            id={id}
          />
          {history && (
            <section>
              <h2>Stock history</h2>
              {!history.data.length && <p>No movements yet.</p>}
              <ol className="history">
                {history.data.map((m) => (
                  <li key={m.id}>
                    <strong>
                      {m.delta > 0 ? "+" : ""}
                      {m.delta} → {m.balanceAfter} on hand
                    </strong>{" "}
                    · {m.reason}
                    <small>
                      {m.createdAt.toLocaleString("en-PH", {
                        timeZone: "Asia/Manila",
                      })}{" "}
                      PHT · {m.cause}
                    </small>
                    {m.actorId && (
                      <details>
                        <summary>Operator ID</summary>
                        {m.actorId}
                      </details>
                    )}
                  </li>
                ))}
              </ol>
              <div className="actions">
                {history.meta.page > 1 && (
                  <Link
                    href={
                      base + "&id=" + id + "&page=" + (history.meta.page - 1)
                    }
                  >
                    Newer
                  </Link>
                )}
                {history.meta.page < history.meta.totalPages && (
                  <Link
                    href={
                      base + "&id=" + id + "&page=" + (history.meta.page + 1)
                    }
                  >
                    Older
                  </Link>
                )}
              </div>
            </section>
          )}
        </div>
      </div>
    </section>
  );
}
