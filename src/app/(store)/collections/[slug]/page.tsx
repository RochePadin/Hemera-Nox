import { Shelf } from "@/features/catalog/shelf";

export default async function Selection({ params, searchParams }: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return <Shelf params={await searchParams} group="collections" slug={(await params).slug} />;
}
