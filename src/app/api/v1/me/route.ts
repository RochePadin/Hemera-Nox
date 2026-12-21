import { currentActor } from "@/server/auth";
import { authorize } from "@/server/auth/policy";
import pino from "pino";
import { customerProfile } from "@/contracts/identity";

const log = pino({ base: undefined });
let windowStart = 0;
let requests = 0;

export async function GET(request: Request) {
  const requestId = crypto.randomUUID();
  const headers = new Headers({
    "X-Request-Id": requestId,
    "Cache-Control": "no-store",
  });
  function respond(status: number, body: unknown) {
    log.info({ requestId, route: "/api/v1/me", method: "GET", status });
    return Response.json(body, { status, headers });
  }
  const error = (status: number, code: string, message: string) =>
    respond(status, { error: { code, message, requestId } });

  const now = Date.now();
  if (now - windowStart >= 60000) {
    windowStart = now;
    requests = 0;
  }
  if (++requests > 120) {
    headers.set(
      "Retry-After",
      String(Math.ceil((windowStart + 60000 - now) / 1000)),
    );
    return error(429, "RATE_LIMITED", "Try again later.");
  }
  if (new URL(request.url).search)
    return error(422, "VALIDATION_ERROR", "No parameters expected.");
  try {
    const actor = await currentActor(request.headers);
    const status = authorize(actor, "CUSTOMER");
    if (!actor) return error(401, "AUTH_REQUIRED", "Please sign in.");
    if (status !== 200)
      return error(403, "FORBIDDEN", "Customer access required.");
    const { id, email, name, role } = actor;
    return respond(200, {
      data: customerProfile.parse({ id, email, name, role }),
    });
  } catch {
    return error(500, "INTERNAL_ERROR", "Unable to load your profile.");
  }
}
