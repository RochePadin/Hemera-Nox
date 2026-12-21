import { afterAll, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { readFile, readdir, rm } from "node:fs/promises";
import { eq } from "drizzle-orm";
import { db, pool } from "../../src/server/db";
import { media, user } from "../../src/server/db/schema";
import { auth } from "../../src/server/auth";
import { mediaUpload } from "../../src/contracts/media";
import { POST } from "../../src/app/api/v1/media/route";
import { GET } from "../../src/app/api/v1/media/[id]/route";
import { readMedia } from "../../src/server/modules/commerce/media";
import { submitReturn } from "../../src/server/modules/commerce/returns";
import { commerceFixture, deliver } from "../commerce-fixture";
import {
  submitReview,
  moderateReview,
  setHelpful,
} from "../../src/server/modules/commerce/reviews";
import { readFragrance } from "../../src/server/modules/catalog/service";
import { comparisonCatalog } from "../../src/server/modules/commerce/shopping";

afterAll(async () => pool.end());

const origin = "http://localhost:3000";
async function synthetic(ext: string, duration?: string, size = "160x90") {
  const path = ".local/tmp/" + crypto.randomUUID() + "." + ext;
  try {
    execFileSync(".local/tools/ffmpeg-9.1-essentials_build/bin/ffmpeg.exe", [
      "-v",
      "error",
      "-f",
      "lavfi",
      "-i",
      "color=red:size=" + size,
      ...(ext === "mp4" ? ["-f", "lavfi", "-i", "sine=frequency=440"] : []),
      ...(duration ? ["-t", duration] : ["-frames:v", "1"]),
      "-metadata",
      "title=synthetic-private-value",
      path,
    ]);
    return new Uint8Array(await readFile(path));
  } finally {
    await rm(path, { force: true });
  }
}

async function session(email: string) {
  const { headers, response } = await auth().api.signUpEmail({
    body: { email, password: crypto.randomUUID(), name: "Buyer" },
    returnHeaders: true,
  });
  const [buyer] = await db
    .select()
    .from(user)
    .where(eq(user.id, response.user.id));
  return { buyer, cookie: headers.get("set-cookie")?.split(";")[0] ?? "" };
}
function upload(
  cookie: string,
  mime: string,
  body: Uint8Array<ArrayBuffer>,
  purpose = "REVIEW",
  signal?: AbortSignal,
) {
  return POST(
    new Request(origin + "/api/v1/media?purpose=" + purpose, {
      method: "POST",
      headers: { cookie, origin, "X-HN-Request": "1", "Content-Type": mime },
      body,
      signal,
    }),
  );
}
function view(id: string, range?: string, cookie = "") {
  return GET(
    new Request(origin + "/api/v1/media/" + id, {
      headers: { cookie, ...(range ? { range } : {}) },
    }),
    { params: Promise.resolve({ id }) },
  );
}
async function uploaded(response: Response) {
  expect(response.status).toBe(201);
  return mediaUpload.parse((await response.json()).data).id;
}
it("rejects mismatched unsafe and oversized media", async () => {
  const fixture = await commerceFixture();
  try {
    const { cookie } = await session(fixture.email());
    const photo = await synthetic("png");
    expect((await upload("", "image/png", photo)).status).toBe(401);
    expect((await upload(cookie, "image/jpeg", photo)).status).toBe(422);
    expect((await upload(cookie, "image/png", photo.slice(0, -2))).status).toBe(
      422,
    );
    expect(
      (
        await upload(
          cookie,
          "image/png",
          await synthetic("png", undefined, "4002x4000"),
        )
      ).status,
    ).toBe(422);
    expect(
      (await upload(cookie, "video/mp4", await synthetic("mp4", "15.04")))
        .status,
    ).toBe(422);
    expect(
      (await upload(cookie, "image/png", new Uint8Array(5 * 1024 * 1024 + 1)))
        .status,
    ).toBe(413);
    const abort = new AbortController();
    abort.abort();
    expect(
      (await upload(cookie, "image/png", photo, "REVIEW", abort.signal)).ok,
    ).toBe(false);
    const id = await uploaded(
      await upload(cookie, "video/webm", await synthetic("webm", "15")),
    );
    const [row] = await db.select().from(media).where(eq(media.id, id));
    expect(row.durationMs).toBe(15000);
    expect((await view(id)).status).toBe(404);
    const privateFile = await view(id, undefined, cookie);
    expect(privateFile.status).toBe(200);
    expect(
      Buffer.from(await privateFile.arrayBuffer()).includes(
        "synthetic-private-value",
      ),
    ).toBe(false);
    await db
      .update(media)
      .set({ createdAt: new Date(Date.now() - 86400001) })
      .where(eq(media.id, id));
    expect((await view(id, undefined, cookie)).status).toBe(404);
    const clip = await uploaded(
      await upload(cookie, "video/mp4", await synthetic("mp4", "15")),
    );
    const [audio] = await db.select().from(media).where(eq(media.id, clip));
    expect(audio.durationMs).toBe(15000);
    expect(await db.$count(media, eq(media.id, id))).toBe(0);
    for (let attempt = 8; attempt < 12; attempt++)
      expect((await upload(cookie, "image/svg+xml", photo)).status).toBe(415);
    expect((await upload(cookie, "image/png", photo)).status).toBe(429);
  } finally {
    await fixture.cleanup();
  }
}, 30000);

it("counts the raw upload and normalized file together against staging space", async () => {
  const fixture = await commerceFixture();
  try {
    const { buyer, cookie } = await session(fixture.email());
    const photo = await synthetic("png");
    const id = await uploaded(await upload(cookie, "image/png", photo));
    const [row] = await db.select().from(media).where(eq(media.id, id));
    const remaining = Math.max(photo.byteLength, row.bytes) + 1;
    const mib = 1024 * 1024;
    const sizes = [25 * mib, 25 * mib, 10 * mib - row.bytes - remaining];
    for (const bytes of sizes)
      await db.insert(media).values({
        id: crypto.randomUUID(),
        ownerId: buyer.id,
        purpose: "REVIEW",
        mime: "video/webm",
        durationMs: 1000,
        bytes,
      });
    const before = await readdir(".local/tmp/media-test");
    expect((await upload(cookie, "image/png", photo)).status).toBe(413);
    expect(await readdir(".local/tmp/media-test")).toEqual(before);
    expect(await db.$count(media, eq(media.ownerId, buyer.id))).toBe(4);
  } finally {
    await fixture.cleanup();
  }
});

it("withdraws media when approval changes", async () => {
  const fixture = await commerceFixture();
  try {
    const admin = await fixture.user("ADMIN");
    const { buyer, cookie } = await session(fixture.email());
    const other = await fixture.user();
    const { fragranceId, variantId } = await fixture.catalog(admin);
    const order = await deliver(admin, await fixture.purchase(buyer));
    await deliver(admin, await fixture.purchase(other));
    const photo = await synthetic("png");
    const video = await synthetic("webm", "15");
    const photos = [];
    const batches = Array.from({ length: 2 }, () =>
      upload(cookie, "image/png", photo).then(uploaded),
    );
    photos.push(...(await Promise.all(batches)));
    for (let i = 2; i < 6; i++)
      photos.push(await uploaded(await upload(cookie, "image/png", photo)));
    const first = await uploaded(await upload(cookie, "video/webm", video));
    const second = await uploaded(await upload(cookie, "video/webm", video));
    const evidence = await uploaded(
      await upload(cookie, "image/png", photo, "RETURN"),
    );
    const submit = (mediaIds: string[]) =>
      submitReview(buyer, fragranceId, {
        rating: 5,
        body: "  ",
        longevity: 4,
        projection: 3,
        scentAccuracy: 5,
        mediaIds,
      });
    await expect(submit(photos)).rejects.toMatchObject({ status: 422 });
    await expect(submit([first, second])).rejects.toMatchObject({
      status: 422,
    });
    await expect(submit([evidence])).rejects.toMatchObject({ status: 404 });
    await expect(
      submitReview(other, fragranceId, { rating: 4, mediaIds: [first] }),
    ).rejects.toMatchObject({ status: 404 });
    const attempt = crypto.randomUUID();
    const claim = {
      lines: [{ variantId, quantity: 1 }],
      mediaIds: [evidence],
      reason: "Bottle",
      explanation: "Seal",
    };
    const result = await submitReturn(buyer, order.id, attempt, claim);
    expect(result.data.media).toEqual([{ id: evidence, mime: "image/jpeg" }]);
    expect((await submitReturn(buyer, order.id, attempt, claim)).created).toBe(
      false,
    );
    await expect(
      submitReturn(buyer, order.id, attempt, { ...claim, mediaIds: [] }),
    ).rejects.toMatchObject({ status: 409 });
    await expect(readMedia(other, evidence)).rejects.toMatchObject({
      status: 404,
    });
    await expect(readMedia(admin, evidence)).resolves.toMatchObject({
      mime: "image/jpeg",
    });
    await expect(
      readMedia({ ...admin, adminProfile: "CATALOG" }, evidence),
    ).rejects.toMatchObject({ status: 404 });
    const ids = [...photos.slice(0, 5), first];
    const pending = await submit(ids);
    expect(pending).toMatchObject({
      body: null,
      longevity: 4,
      projection: 3,
      scentAccuracy: 5,
    });
    expect(pending.media.map((m) => m.id)).toEqual(ids);
    expect((await view(first)).status).toBe(404);
    await moderateReview(admin, pending.id, { status: "APPROVED" });
    await expect(
      moderateReview(admin, pending.id, { status: "REJECTED" }),
    ).rejects.toThrow();
    expect((await view(evidence)).status).toBe(404);
    expect((await view(first, "bytes=999999999-")).status).toBe(416);
    const publicRange = await view(first, "bytes=0-19");
    expect(publicRange.status).toBe(206);
    expect(publicRange.headers.get("cache-control")).toContain("no-store");
    expect(publicRange.headers.get("x-content-type-options")).toBe("nosniff");
    expect((await publicRange.arrayBuffer()).byteLength).toBe(20);
    await moderateReview(admin, pending.id, {
      status: "REJECTED",
      reason: "Private information",
    });
    expect((await view(first, "bytes=0-19")).status).toBe(404);
    expect((await view(ids[0])).status).toBe(404);
    await expect(readMedia(buyer, first)).resolves.toMatchObject({
      mime: "video/webm",
    });
  } finally {
    await fixture.cleanup();
  }
}, 30000);

it("publishes a star-only rating once across sizes", async () => {
  const fixture = await commerceFixture();
  try {
    const admin = await fixture.user("ADMIN");
    const buyer = await fixture.user();
    const voter = await fixture.user();
    const { fragranceId, variantId, secondVariantId } = await fixture.catalog(
      admin,
      { secondStock: 1 },
    );
    for (const id of [variantId, secondVariantId])
      await deliver(admin, await fixture.purchase(buyer, { id }));
    const rate = (id?: string) =>
      submitReview(buyer, fragranceId, { rating: 5, variantId: id });
    await expect(rate()).rejects.toMatchObject({ status: 422 });
    const pending = await rate(variantId);
    expect(pending.status).toBe("PENDING");
    await expect(rate(secondVariantId)).rejects.toMatchObject({ status: 409 });
    await expect(setHelpful(voter, pending.id, true)).rejects.toMatchObject({
      status: 404,
    });
    await moderateReview(admin, pending.id, { status: "APPROVED" });
    await expect(setHelpful(buyer, pending.id, true)).rejects.toMatchObject({
      status: 403,
    });
    expect(await setHelpful(voter, pending.id, true)).toBe(1);
    await expect(setHelpful(voter, pending.id, true)).rejects.toMatchObject({
      status: 409,
    });
    const detail = await readFragrance(fragranceId, { sort: "helpful" });
    expect(detail.reviews.data[0]).toMatchObject({
      rating: 5,
      body: null,
      sizeMl: 50,
      helpfulCount: 1,
    });
    expect(detail.item.distribution).toEqual([0, 0, 0, 0, 1]);
    expect(await setHelpful(voter, pending.id, false)).toBe(0);
    await expect(
      setHelpful({ ...voter, status: "SUSPENDED" }, pending.id, true),
    ).rejects.toMatchObject({ status: 403 });
    await moderateReview(admin, pending.id, {
      status: "REJECTED",
      reason: "Test withdrawal",
    });
    const hidden = { ratingCount: 0, averageRating: null };
    expect((await readFragrance(fragranceId)).item).toMatchObject(hidden);
    expect(
      (await comparisonCatalog(null)).find((item) => item.id === fragranceId),
    ).toMatchObject(hidden);
  } finally {
    await fixture.cleanup();
  }
});
