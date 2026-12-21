import { toNextJsHandler } from "better-auth/next-js";
import { auth, currentActor, signOut } from "@/server/auth";
import { authActions } from "@/contracts/identity";

function reject(status: number, message = "Invalid request.") {
  return Response.json({ message }, { status });
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  if (url.pathname !== "/api/auth/get-session" || url.search)
    return reject(404);
  const headers = new Headers(request.headers);
  headers.set("x-hn-local-source", "127.0.0.1");
  return toNextJsHandler(auth()).GET(
    new Request(url, { headers, signal: request.signal }),
  );
}

export async function POST(request: Request) {
  const url = new URL(request.url);
  const action = url.pathname.slice("/api/auth/".length);
  const schema = authActions.get(action);
  if (!schema || url.search) return reject(404);
  if (request.headers.get("origin") !== process.env.BETTER_AUTH_URL)
    return reject(403);
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json")
    return reject(415);

  const reader = request.body?.getReader();
  if (!reader) return reject(400);
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0;
  let input;
  try {
    let body = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 65536) {
        await reader.cancel();
        return reject(413);
      }
      body += decoder.decode(value, { stream: true });
    }
    input = schema.safeParse(JSON.parse(body + decoder.decode()));
  } catch {
    return reject(400);
  }
  if (!input.success) return reject(422);
  if (action === "change-password" || action === "update-user") {
    const actor = await currentActor(request.headers);
    if (!actor) return reject(401);
    if (actor.status !== "ACTIVE") return reject(403);
  }
  const headers = new Headers(request.headers);
  headers.delete("content-length");
  headers.delete("x-real-ip");
  headers.delete("x-forwarded-for");
  headers.set("x-hn-local-source", "127.0.0.1");
  const send = () =>
    toNextJsHandler(auth()).POST(
      new Request(request.url, {
        method: "POST",
        headers,
        body: JSON.stringify(input.data),
      }),
    );
  return action === "sign-out" ? signOut(headers, send) : send();
}
