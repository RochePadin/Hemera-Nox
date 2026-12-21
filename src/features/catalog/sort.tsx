"use client";

import { Icon } from "@/components/icon";
import type { Filters } from "@/contracts/catalog";

export function Sort({ value }: { value: Filters["sort"] }) {
  return (
    <label className="sort-order" title="Sort fragrances">
      <Icon name="sort" size={18} />
      <select
        aria-label="Sort fragrances"
        name="sort"
        defaultValue={value}
        onChange={(event) => event.currentTarget.form?.requestSubmit()}
      >
        <option value="newest">Newest</option>
        <option value="name_asc">Name A–Z</option>
        <option value="price_asc">Price low to high</option>
        <option value="price_desc">Price high to low</option>
      </select>
    </label>
  );
}
