import Image from "next/image";
import { Icon } from "@/components/icon";
import type { Card } from "@/contracts/catalog";

export function Flacon({
  item,
  loading = "eager",
}: {
  item: Pick<Card, "name" | "imageKey" | "brand">;
  loading?: "lazy" | "eager";
}) {
  return (
    <div className={"portrait " + item.imageKey} aria-hidden="true">
      <BottleStill
        finish={item.imageKey}
        name={item.name}
        maker={item.brand.name}
        loading={loading}
      />
    </div>
  );
}

export function BottleStill({
  finish,
  name,
  maker,
  loading = "eager",
}: {
  finish: Card["imageKey"];
  name: string;
  maker: string;
  loading?: "lazy" | "eager";
}) {
  return (
    <div className={"bottle-still " + finish}>
      <Image
        src={"/art/" + finish + ".webp"}
        width={900}
        height={900}
        loading={loading}
        unoptimized
        alt=""
      />
      <div className="bottle-label" data-name={name}>
        <Icon name="star" />
        <span>{maker}</span>
      </div>
    </div>
  );
}
