import { Icon } from "@/components/icon";
import Link from "next/link";
import { pesos } from "@/contracts/catalog";
import type { Quote } from "@/contracts/commerce";

export function Totals({
  value,
}: {
  value: Pick<
    Quote,
    "shipping" | "subtotal" | "total" | "couponCode" | "discount"
  >;
}) {
  return (
    <dl className="totals">
      <div>
        <dt>Subtotal</dt>
        <dd>{pesos(value.subtotal)}</dd>
      </div>
      {value.couponCode && (
        <div className="text-sand">
          <dt className="min-w-0">Coupon · {value.couponCode}</dt>
          <dd>−{pesos(value.discount)}</dd>
        </div>
      )}
      <div>
        <dt>Philippine delivery</dt>
        <dd>{pesos(value.shipping)}</dd>
      </div>
      <div>
        <dt>Total</dt>
        <dd>{pesos(value.total)}</dd>
      </div>
    </dl>
  );
}

export function Pages({
  meta,
  filters = {},
  hash,
}: {
  meta: { page: number; totalPages: number };
  filters?: Record<string, string>;
  hash?: string;
}) {
  const { page, totalPages } = meta;
  if (page === 1 && totalPages <= 1) return null;
  return (
    <nav className="editions" aria-label="Pages">
      {page > 1 && (
        <Link
          className="inline-flex items-center gap-2"
          href={{
            hash,
            query: {
              ...filters,
              page: Math.max(1, Math.min(totalPages, page - 1)),
            },
          }}
        >
          <Icon name="back" size={17} /> Previous
        </Link>
      )}
      {page <= totalPages && (
        <span>
          Page {page} of {totalPages}
        </span>
      )}
      {page < totalPages && (
        <Link
          className="inline-flex items-center gap-2"
          href={{ hash, query: { ...filters, page: page + 1 } }}
        >
          Next <Icon name="next" size={17} />
        </Link>
      )}
    </nav>
  );
}

export function statusLabel(status: string) {
  return status.charAt(0) + status.slice(1).toLowerCase().replaceAll("_", " ");
}
