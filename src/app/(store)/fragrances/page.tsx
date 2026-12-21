import { Shelf } from "@/features/catalog/shelf";

export const metadata = { title: "Fragrances" };

export default async function Fragrances({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return <Shelf params={await searchParams} />;
}
