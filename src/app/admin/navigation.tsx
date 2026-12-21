"use client";

import Link from "next/link";
import { useSelectedLayoutSegment } from "next/navigation";
import { Icon } from "@/components/icon";
import { can, type AdminProfile } from "@/contracts/access";

const destinations = [
  [null, "Overview", "overview", "overview"],
  ["catalog", "Catalog", "perfume", "inventory"],
  ["orders", "Orders", "order", "orders"],
  ["returns", "Returns", "back", "inspection"],
  ["customers", "Customers", "user", "customers"],
  ["reviews", "Reviews", "rating", "moderation"],
  ["coupons", "Coupons", "coupon", "coupons"],
  ["staff", "Staff", "user", "access"],
  ["activity", "Activity log", "calendar", "ownActivity"],
] as const;

export function Navigation({ profile }: { profile: AdminProfile | null }) {
  const current = useSelectedLayoutSegment();
  return (
    <nav aria-label="Administration">
      {destinations
        .filter(([, , , capability]) => can(profile, capability))
        .map(([segment, title, icon]) => (
          <Link
            key={title}
            href={segment ? "/admin/" + segment : "/admin"}
            aria-current={segment === current ? "page" : undefined}
          >
            <Icon name={icon} size={19} />
            {segment === "catalog" && !can(profile, "catalog")
              ? "Inventory"
              : title}
          </Link>
        ))}
    </nav>
  );
}
