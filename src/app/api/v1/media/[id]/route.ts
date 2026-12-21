import { openAsBlob } from "node:fs";
import { currentActor } from "@/server/auth";
import { CatalogError } from "@/server/modules/catalog/model";
import { readMedia } from "@/server/modules/commerce/media";
import { mediaResponse } from "../response";

function byteRange(value: string | null, size: number, headers: Headers) {
  if (value === null) return { start: 0, end: size - 1 };
  const match = /^bytes=(\d*)-(\d*)$/.exec(value);
  const start = match?.[1]
    ? Number(match[1])
    : Math.max(0, size - Number(match?.[2]));
  const end =
    match?.[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  if (!match || start > end) {
    headers.set("Content-Range", "bytes */" + size);
    throw new CatalogError(
      "RANGE_NOT_SATISFIABLE",
      "Choose one available byte range.",
      416,
    );
  }
  headers.set("Content-Range", `bytes ${start}-${end}/${size}`);
  return { start, end };
}
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return mediaResponse(async (headers) => {
    if (new URL(request.url).search)
      throw new CatalogError("VALIDATION_ERROR", "No query expected.", 422);
    const file = await readMedia(
      await currentActor(request.headers),
      (await params).id,
    );
    const range = request.headers.get("range");
    const { start, end } = byteRange(range, file.bytes, headers);
    const blob = await openAsBlob(file.path).catch(() => {
      throw new CatalogError("NOT_FOUND", "Attachment not found.", 404);
    });
    headers.set("Accept-Ranges", "bytes");
    headers.set("Content-Type", file.mime);
    headers.set("Content-Length", String(end - start + 1));
    return new Response(blob.slice(start, end + 1), {
      status: range === null ? 200 : 206,
      headers,
    });
  });
}
