"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef, useState } from "react";
import type { Card } from "@/contracts/catalog";
import { Icon } from "@/components/icon";
import { BottleStill } from "./flacon";
import { actionFor, bottle } from "./comparison-model";
import { choose, useShortlist } from "./shortlist";

export function CompareButton({ item, sku }: { item: Card; sku: string }) {
  const items = useShortlist();
  const dialog = useRef<HTMLDialogElement>(null);
  const action = actionFor(items ?? [], item.id, sku);
  const active = action === "remove";
  const label = active ? "Added" : action === "update" ? "Update" : "Compare";
  return (
    <>
      <button
        type="button"
        className="compare-toggle"
        aria-label={
          (action === "update" ? "Update size for " : "Compare ") +
          item.name +
          (active ? " · Added" : "")
        }
        aria-pressed={active}
        title={active ? "Remove from comparison" : label}
        disabled={!items}
        onClick={() => {
          if (action === "replace") dialog.current?.showModal();
          else if (active) choose(undefined, item.id);
          else choose(bottle(item, sku));
        }}
      >
        <Icon name={active ? "check" : "compare"} size={18} />
        <span>{label}</span>
      </button>
      {items && action === "replace" && (
        <dialog
          ref={dialog}
          className="compare-replace"
          aria-label="Replace a fragrance"
        >
          <h2>Compare {item.name}</h2>
          <p className="mb-4 text-sand">Choose a fragrance to replace.</p>
          {items.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                dialog.current?.close();
                choose(bottle(item, sku), p.id);
              }}
            >
              {p.name}
              <Icon name="swap" size={18} />
            </button>
          ))}
          <button type="button" onClick={() => dialog.current?.close()}>
            Cancel
          </button>
        </dialog>
      )}
    </>
  );
}

export function ComparisonTray() {
  const path = usePathname();
  const items = useShortlist();
  const [collapsed, setCollapsed] = useState(false);
  if (
    !items?.length ||
    !/^\/(fragrances|brands|collections|finder)(\/|$)/.test(path)
  )
    return null;
  return (
    <aside className="compare-tray" aria-label="Comparison">
      <button
        className="icon-link"
        aria-expanded={!collapsed}
        title={collapsed ? "Expand comparison" : "Collapse comparison"}
        aria-label={collapsed ? "Expand comparison" : "Collapse comparison"}
        onClick={() => setCollapsed(!collapsed)}
      >
        <Icon name="up" size={17} />
      </button>
      {!collapsed &&
        items.map((p) => (
          <button
            key={p.id}
            className="tray-item"
            aria-label={"Remove " + p.name}
            title={"Remove " + p.name}
            onClick={() => choose(undefined, p.id)}
          >
            <BottleStill finish={p.imageKey} name={p.name} maker="" />
            <span>{p.name}</span>
            <Icon name="close" size={15} />
          </button>
        ))}
      <Link href="/compare" prefetch={false}>
        <Icon name="compare" size={18} />
        <span aria-live="polite">Compare ({items.length})</span>
      </Link>
    </aside>
  );
}
