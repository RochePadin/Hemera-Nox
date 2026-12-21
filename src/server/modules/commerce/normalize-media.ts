import { execFile } from "node:child_process";
import { readFile, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { z } from "zod";
import type { Attachment, Purpose } from "../../../contracts/media";
import { CatalogError } from "../catalog/model";

export type NormalizedFile = Pick<Attachment, "mime"> & {
  path: string;
  bytes: number;
  durationMs: number | null;
};
const run = promisify(execFile);
const binary = join(
  process.cwd(),
  ".local",
  "tools",
  "ffmpeg-9.1-essentials_build",
  "bin",
);
const probe = z.object({
  streams: z.array(
    z.object({
      codec_type: z.string(),
      index: z.int(),
      sample_rate: z.coerce.number().positive().optional(),
      codec_name: z.string(),
      width: z.number().optional(),
      height: z.number().optional(),
      duration: z.coerce.number().optional(),
      nb_read_packets: z.coerce.number().optional(),
      disposition: z.object({ attached_pic: z.number() }),
    }),
  ),
  format: z.object({ duration: z.coerce.number().optional() }),
  packets: z
    .array(
      z.object({
        pts_time: z.coerce.number(),
        stream_index: z.int(),
        side_data_list: z
          .array(
            z.object({ discard_padding: z.int().nonnegative().optional() }),
          )
          .optional(),
        duration_time: z.coerce.number().optional(),
      }),
    )
    .optional(),
});
function invalid() {
  return new CatalogError(
    "VALIDATION_ERROR",
    "Choose a valid photo or a video up to 15 seconds.",
    422,
  );
}
function oversized() {
  return new CatalogError(
    "BODY_TOO_LARGE",
    "The file exceeds the media size limit.",
    413,
  );
}
function identify(data: Buffer) {
  const starts = (hex: string) =>
    data.subarray(0, hex.length / 2).equals(Buffer.from(hex, "hex"));
  if (starts("ffd8ff") && data.subarray(-2).equals(Buffer.from("ffd9", "hex")))
    return ["image/jpeg", "jpeg_pipe"];
  if (
    starts("89504e470d0a1a0a") &&
    data.subarray(-8).equals(Buffer.from("49454e44ae426082", "hex")) &&
    !data.includes("acTL")
  )
    return ["image/png", "png_pipe"];
  if (
    starts("52494646") &&
    data.toString("ascii", 8, 12) === "WEBP" &&
    data.readUInt32LE(4) + 8 === data.length &&
    !data.includes("ANIM") &&
    !data.includes("ANMF")
  )
    return ["image/webp", "webp_pipe"];
  if (
    data.toString("ascii", 4, 8) === "ftyp" &&
    /^(isom|iso[2-9]|mp4[12]|avc1|M4V )$/.test(data.toString("ascii", 8, 12))
  )
    return ["video/mp4", "mov"];
  if (starts("1a45dfa3") && data.subarray(0, 128).includes("webm"))
    return ["video/webm", "matroska"];
  throw invalid();
}

export async function normalizeMedia(
  file: string,
  purpose: Purpose,
  declared?: string,
  requestSignal?: AbortSignal,
  available = 60 * 1024 * 1024,
): Promise<NormalizedFile> {
  const deadline = AbortSignal.timeout(30000);
  const signal = requestSignal
    ? AbortSignal.any([requestSignal, deadline])
    : deadline;
  const size = (await stat(file)).size;
  if (size >= available || size > 25 * 1024 * 1024) throw oversized();
  const [type, format] = identify(await readFile(file, { signal }));
  const photo = type.startsWith("image/");
  if ((declared && type !== declared) || (!photo && purpose === "RETURN"))
    throw invalid();
  const limit = (photo ? 5 : 25) * 1024 * 1024;
  if (size > limit) throw oversized();
  const max = Math.min(available - size, limit);
  const output = file.endsWith(".raw")
    ? file.slice(0, -4)
    : file + ".normalized";
  const pixels = photo ? 16000000 : 1920 * 1080;
  const options = [
    "-v",
    "error",
    "-max_alloc",
    "134217728",
    "-protocol_whitelist",
    "file",
    "-threads",
    "1",
    "-max_pixels",
    String(pixels),
  ];
  async function invoke(command: string, args: string[]) {
    const { stdout, stderr } = await run(
      join(binary, command + ".exe"),
      [...options, ...args],
      { windowsHide: true, signal, timeout: 30000, maxBuffer: 1024 * 1024 },
    );
    if (stderr.trim()) throw invalid();
    return stdout;
  }
  async function inspect(path: string, demuxer: string) {
    const raw = await invoke("ffprobe", [
      "-f",
      demuxer,
      "-count_packets",
      "-show_entries",
      "stream=index,codec_type,codec_name,width,height,duration,nb_read_packets,sample_rate:stream_disposition=attached_pic:format=duration" +
        (photo
          ? ""
          : ":packet=stream_index,pts_time,duration_time:packet_side_data=discard_padding"),
      "-of",
      "json",
      "-i",
      path,
    ]);
    const { streams, format, packets } = probe.parse(JSON.parse(raw));
    const video = streams.filter((s) => s.codec_type === "video");
    const audio = streams.filter((s) => s.codec_type === "audio");
    if (
      video.length !== 1 ||
      audio.length > (photo ? 0 : 1) ||
      streams.length !== video.length + audio.length
    )
      throw invalid();
    const { width, height, disposition, nb_read_packets, codec_name } =
      video[0];
    if (
      !width ||
      !height ||
      width * height > pixels ||
      disposition.attached_pic ||
      !nb_read_packets
    )
      throw invalid();
    if (photo) {
      if (
        !["mjpeg", "png", "webp"].includes(codec_name) ||
        nb_read_packets !== 1
      )
        throw invalid();
      return null;
    }
    if (
      Math.min(width, height) > 1080 ||
      Math.max(width, height) > 1920 ||
      !["vp8", "vp9", "av1", "h264", "hevc", "mpeg4"].includes(codec_name) ||
      !packets?.length
    )
      throw invalid();
    const duration = Math.max(
      format.duration ?? 0,
      ...streams.map((s) => s.duration ?? 0),
      ...packets.map((p) => {
        // AAC's final packet can include explicitly discarded encoder padding.
        const samples = p.side_data_list?.[0]?.discard_padding ?? 0;
        const trim =
          demuxer === "mov" &&
          audio[0]?.index === p.stream_index &&
          audio[0].sample_rate
            ? samples / audio[0].sample_rate
            : 0;
        return p.pts_time + Math.max(0, (p.duration_time ?? 0) - trim);
      }),
    );
    if (!(duration > 0 && duration <= 15.000001)) throw invalid();
    return Math.round(duration * 1000);
  }
  try {
    const durationMs = await inspect(file, format);
    const encode = photo
      ? ["-frames:v", "1", "-c:v", "mjpeg", "-q:v", "3", "-f", "image2pipe"]
      : [
          "-c:v",
          "libvpx",
          "-deadline",
          "realtime",
          "-cpu-used",
          "8",
          "-b:v",
          "2400k",
          "-pix_fmt",
          "yuv420p",
          "-c:a",
          "libopus",
          // Leave room for the Opus encoder delay at the 15-second boundary.
          "-af",
          "atrim=end=14.99",
          "-f",
          "webm",
        ];
    await invoke("ffmpeg", [
      "-nostdin",
      "-n",
      "-xerror",
      "-err_detect",
      "explode",
      "-f",
      format,
      "-i",
      file,
      "-map_metadata",
      "-1",
      "-map_chapters",
      "-1",
      "-threads",
      "2",
      "-fs",
      String(max + 1),
      ...encode,
      output,
    ]);
    const bytes = (await stat(output)).size;
    if (!bytes || bytes > max) throw oversized();
    await inspect(output, photo ? "jpeg_pipe" : "matroska");
    return {
      path: output,
      mime: photo ? "image/jpeg" : "video/webm",
      bytes,
      durationMs,
    };
  } catch (error) {
    await rm(output, { force: true });
    if (error instanceof CatalogError) throw error;
    if (
      error instanceof Error &&
      "code" in error &&
      ["ENOENT", "EACCES", "EPERM"].includes(String(error.code))
    )
      throw new CatalogError(
        "TEMPORARILY_UNAVAILABLE",
        "Uploads are unavailable.",
        503,
      );
    throw invalid();
  }
}
