import { CatalogError } from "@/server/modules/catalog/model";

export async function mediaResponse(
  handler: (headers: Headers) => Promise<Response>,
) {
  const requestId = crypto.randomUUID();
  const headers = new Headers({
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
    "X-Request-Id": requestId,
    "Cross-Origin-Resource-Policy": "same-origin",
  });
  try {
    return await handler(headers);
  } catch (cause) {
    const { code, status, message } =
      cause instanceof CatalogError
        ? cause
        : new CatalogError(
            "INTERNAL_ERROR",
            "The store is temporarily unavailable.",
            500,
          );
    if (status === 429) headers.set("Retry-After", "60");
    return Response.json(
      { error: { code, message, requestId } },
      { status, headers },
    );
  }
}
