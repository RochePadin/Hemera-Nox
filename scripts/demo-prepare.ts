import { randomBytes, randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { join } from "node:path";
import { link, mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { z } from "zod";
import { normalizeMedia } from "../src/server/modules/commerce/normalize-media";
import { hash } from "../src/server/modules/commerce/model";

const config = z.strictObject({
  namespace: z.union([
    z.literal("presentation"),
    z.string().regex(/^test-[a-f0-9-]{36}$/),
  ]),
  anchor: z.iso.datetime(),
  accounts: z
    .array(
      z.strictObject({
        email: z.email(),
        password: z.string().regex(/^[a-f0-9]{48}$/),
      }),
    )
    .length(37),
  media: z.array(z.uuid()).length(3),
});
export type DemoConfig = z.infer<typeof config>;
function isCode(error: unknown, code: string) {
  return error instanceof Error && "code" in error && error.code === code;
}
export async function demoCredentials(
  path: string,
  namespace: string,
  anchor: Date,
) {
  function email(i: number) {
    const name =
      i === 0
        ? "operations"
        : i === 1
          ? "catalog"
          : "buyer" + String(i - 1).padStart(2, "0");
    return name + "@" + namespace + ".example.test";
  }
  async function load() {
    const data = config.parse(JSON.parse(await readFile(path, "utf8")));
    if (
      data.namespace !== namespace ||
      data.accounts.some((account, i) => account.email !== email(i)) ||
      new Set(data.accounts.map((a) => a.password)).size !== 37 ||
      new Set(data.media).size !== 3
    )
      throw Error("Invalid demo credentials");
    return data;
  }
  try {
    return await load();
  } catch (error) {
    if (!isCode(error, "ENOENT")) throw error;
  }
  const tmp = path + "." + randomUUID();
  const accounts = Array.from({ length: 37 }, (_, i) => ({
    email: email(i),
    password: randomBytes(24).toString("hex"),
  }));
  try {
    await writeFile(
      tmp,
      JSON.stringify(
        {
          namespace,
          anchor: anchor.toISOString(),
          accounts,
          media: [randomUUID(), randomUUID(), randomUUID()],
        },
        null,
        2,
      ),
      { flag: "wx", mode: 0o600 },
    );
    try {
      await link(tmp, path);
    } catch (error) {
      if (!isCode(error, "EEXIST")) throw error;
    }
  } finally {
    await rm(tmp, { force: true });
  }
  return load();
}
export function fixtureId(namespace: string, key: string) {
  const h = hash(namespace + ":" + key);
  return [
    h.slice(0, 8),
    h.slice(8, 12),
    "4" + h.slice(13, 16),
    "8" + h.slice(17, 20),
    h.slice(20, 32),
  ].join("-");
}
export async function prepareMedia(data: DemoConfig) {
  const test = data.namespace !== "presentation";
  const directory = test ? ".local/tmp/media-test" : ".local/media";
  await mkdir(directory, { recursive: true });
  const files = [];
  for (const [i, id] of data.media.entries()) {
    const final = join(directory, id),
      temp = join(directory, randomUUID());
    const video = i === 2;
    const raw = temp + ".raw";
    try {
      const image = i === 1 ? "marine" : "citrus";
      await promisify(execFile)(
        join(".local/tools/ffmpeg-9.1-essentials_build/bin/ffmpeg.exe"),
        [
          "-v",
          "error",
          "-nostdin",
          "-n",
          ...(video ? ["-loop", "1", "-framerate", "12"] : []),
          "-i",
          "public/art/" + image + ".webp",
          "-vf",
          "scale=480:-2" + (video ? ",fade=in:0:8,fade=out:26:10" : ""),
          ...(video
            ? ["-t", "3", "-c:v", "libvpx", "-pix_fmt", "yuv420p", "-f", "webm"]
            : ["-frames:v", "1", "-c:v", "mjpeg", "-f", "image2pipe"]),
          raw,
        ],
        { windowsHide: true, timeout: 30000 },
      );
      const { mime, durationMs } = await normalizeMedia(raw, "REVIEW");
      // Preserve the exact encoded bytes across retries, including WebM container IDs.
      const staged = final + ".demo";
      try {
        await link(temp, staged);
      } catch (error) {
        if (!isCode(error, "EEXIST")) throw error;
      }
      try {
        await link(staged, final);
      } catch (error) {
        if (!isCode(error, "EEXIST")) throw error;
      }
      const saved = await stat(staged, { bigint: true });
      const published = await stat(final, { bigint: true });
      if (saved.ino !== published.ino || saved.dev !== published.dev)
        throw Error("Demo media collision");
      files.push({ id, mime, bytes: Number(saved.size), durationMs });
    } finally {
      await rm(raw, { force: true });
      await rm(temp, { force: true });
    }
  }
  return files;
}
