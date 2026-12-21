import { mediaQuery, mediaUpload } from "@/contracts/media";
import { currentActor } from "@/server/auth";
import { CatalogError } from "@/server/modules/catalog/model";
import { stageMedia } from "@/server/modules/commerce/media";
import { required } from "@/server/modules/commerce/shopping";
import { mediaResponse } from "./response";

export async function POST(request: Request) {
  return mediaResponse(async (headers) => {
    if (
      request.headers.get("origin") !== process.env.BETTER_AUTH_URL ||
      request.headers.get("x-hn-request") !== "1" ||
      request.headers.get("sec-fetch-site") === "cross-site"
    )
      throw new CatalogError("ORIGIN_REJECTED", "Use the local store.", 403);
    const actor = required(await currentActor(request.headers));
    const params = new URL(request.url).searchParams;
    const query = mediaQuery.safeParse(Object.fromEntries(params));
    if (!query.success || params.size !== 1)
      throw new CatalogError(
        "VALIDATION_ERROR",
        "Choose an upload purpose.",
        422,
      );
    const data = await stageMedia(
      actor,
      query.data.purpose,
      request.headers.get("content-type") ?? "",
      request.body,
      Number(request.headers.get("content-length")),
      request.signal,
    );
    return Response.json(
      { data: mediaUpload.parse(data) },
      { status: 201, headers },
    );
  });
}
