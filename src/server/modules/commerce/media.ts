import { mkdir, open, rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import { can } from "../../../contracts/access";
import { id as uuid } from "../../../contracts/catalog";
import { photoTypes, videoTypes, type Purpose } from "../../../contracts/media";
import type { Actor } from "../../auth/policy";
import { db } from "../../db";
import { CatalogError } from "../catalog/model";
import type { Tx } from "../catalog/repository";
import { required } from "./shopping";
import { lockActor } from "./shopping-repository";
import * as repo from "./media-repository";
import { normalizeMedia } from "./normalize-media";

const attempts = new Map<string, number[]>();
const uploads = new Map<string, Promise<void>>();
function path(id: string) {
  const test =
    new URL(process.env.DATABASE_URL ?? "").pathname === "/hemera_nox_test";
  return join(
    process.cwd(),
    test ? ".local/tmp/media-test" : ".local/media",
    uuid.parse(id),
  );
}
function missing() {
  return new CatalogError("NOT_FOUND", "Attachment not found.", 404);
}
function tooLarge() {
  return new CatalogError(
    "BODY_TOO_LARGE",
    "This file exceeds the upload or staging limit.",
    413,
  );
}
export async function attachMedia(
  tx: Tx,
  actorId: string,
  ids: string[],
  target: repo.MediaTarget,
) {
  if (!ids.length) return;
  const purpose = "reviewId" in target ? "REVIEW" : "RETURN";
  const rows = await repo.staged(tx, actorId, ids, purpose);
  if (rows.length !== ids.length) throw missing();
  const photos = rows.filter((row) => row.mime === "image/jpeg").length;
  if (photos > 5 || rows.length - photos > (purpose === "REVIEW" ? 1 : 0))
    throw new CatalogError(
      "VALIDATION_ERROR",
      "Attach up to five photos and at most one review video.",
      422,
    );
  for (const [position, id] of ids.entries())
    await repo.link(tx, id, target, position);
}

async function storeStream(
  stream: ReadableStream<Uint8Array>,
  file: string,
  limit: number,
  signal: AbortSignal,
) {
  const handle = await open(file, "wx");
  const reader = stream.getReader();
  const cancel = () => void reader.cancel().catch(() => {});
  signal.addEventListener("abort", cancel, { once: true });
  let bytes = 0;
  try {
    for (;;) {
      signal.throwIfAborted();
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > limit) {
        cancel();
        throw tooLarge();
      }
      await handle.writeFile(value);
    }
    if (!bytes)
      throw new CatalogError("VALIDATION_ERROR", "Choose a file.", 422);
    signal.throwIfAborted();
  } finally {
    signal.removeEventListener("abort", cancel);
    await handle.close();
  }
}

export async function stageMedia(
  actor: Actor | null,
  purpose: Purpose,
  mime: string,
  stream: ReadableStream<Uint8Array> | null,
  length: number,
  signal: AbortSignal,
) {
  const customer = required(actor);
  const now = Date.now();
  for (const [key, times] of attempts)
    if (times[times.length - 1] <= now - 60000) attempts.delete(key);
  const recent = (attempts.get(customer.id) ?? []).filter(
    (t) => t > now - 60000,
  );
  if (recent.length >= 12)
    throw new CatalogError("RATE_LIMITED", "Wait before uploading again.", 429);
  attempts.set(customer.id, [...recent, now]);
  const photo = photoTypes.includes(mime);
  if (!photo && !videoTypes.includes(mime))
    throw new CatalogError(
      "UNSUPPORTED_MEDIA_TYPE",
      "Choose JPEG, PNG, WebP, MP4 or WebM.",
      415,
    );
  if (!photo && purpose === "RETURN")
    throw new CatalogError(
      "VALIDATION_ERROR",
      "Return evidence accepts photos only.",
      422,
    );
  const limit = (photo ? 5 : 25) * 1024 * 1024;
  if (length > limit) throw tooLarge();
  if (!stream) throw new CatalogError("BAD_REQUEST", "Missing file.", 400);
  // A second tab must see the first upload's final staging budget.
  const previous = uploads.get(customer.id);
  const { promise, resolve } = Promise.withResolvers<void>();
  uploads.set(customer.id, promise);
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(30000)]);
  try {
    await previous;
    deadline.throwIfAborted();
    return await persist(customer, purpose, mime, stream, limit, deadline);
  } catch (error) {
    if (deadline.aborted)
      throw new CatalogError(
        "VALIDATION_ERROR",
        "The upload was cancelled or timed out.",
        422,
      );
    throw error;
  } finally {
    resolve();
    if (uploads.get(customer.id) === promise) uploads.delete(customer.id);
  }
}
async function persist(
  customer: Actor,
  purpose: Purpose,
  mime: string,
  stream: ReadableStream<Uint8Array>,
  limit: number,
  signal: AbortSignal,
) {
  await db.transaction(async (tx) => {
    const expired = await repo.reclaim(tx);
    for (const row of expired) await rm(path(row.id), { force: true });
  });
  const id = crypto.randomUUID();
  const file = path(id);
  const raw = file + ".raw";
  await mkdir(dirname(file), { recursive: true });
  const available = await db.transaction((tx) =>
    repo.remaining(tx, customer.id),
  );
  try {
    await storeStream(stream, raw, Math.min(limit, available), signal);
    await db.transaction(async (tx) => {
      await repo.decoderLock(tx);
      signal.throwIfAborted();
      const remaining = await repo.remaining(tx, customer.id);
      const normalized = await normalizeMedia(
        raw,
        purpose,
        mime,
        signal,
        remaining,
      );
      await rm(raw);
      await lockActor(tx, customer);
      signal.throwIfAborted();
      await repo.save(tx, {
        id,
        ownerId: customer.id,
        purpose,
        mime: normalized.mime,
        bytes: normalized.bytes,
        durationMs: normalized.durationMs,
      });
    });
    return { id };
  } catch (error) {
    await rm(raw, { force: true });
    await rm(file, { force: true });
    throw error;
  }
}

export async function readMedia(actor: Actor | null, key: string) {
  const parsed = uuid.safeParse(key);
  if (!parsed.success) throw missing();
  return db.transaction(async (tx) => {
    const row = await repo.read(tx, parsed.data);
    if (!row?.live) throw missing();
    if (row.status !== "APPROVED") {
      const staff =
        actor?.role === "ADMIN" &&
        ((row.reviewId && can(actor.adminProfile, "moderation")) ||
          (row.caseId && can(actor.adminProfile, "inspection")));
      if (
        !actor ||
        actor.status !== "ACTIVE" ||
        (!staff && (actor.role !== "CUSTOMER" || actor.id !== row.ownerId))
      )
        throw missing();
      await lockActor(tx, actor);
    }
    return { path: path(parsed.data), mime: row.mime, bytes: row.bytes };
  });
}
