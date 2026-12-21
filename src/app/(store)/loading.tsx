import { Icon } from "@/components/icon";

export default function Loading() {
  return (
    <div
      className="catalog flex min-h-72 items-center justify-center gap-3"
      role="status"
    >
      <span className="motion-safe:animate-pulse">
        <Icon name="star" />
      </span>{" "}
      Loading…
    </div>
  );
}
