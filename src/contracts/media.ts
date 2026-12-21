import { z } from "zod";
import { id } from "./catalog";
export const mediaQuery = z.strictObject({
  purpose: z.enum(["REVIEW", "RETURN"]),
});
export type Purpose = z.infer<typeof mediaQuery>["purpose"];
export const mediaIds = z
  .array(id)
  .max(6)
  .refine((ids) => new Set(ids).size === ids.length);
export const mediaUpload = z.strictObject({ id });
export const attachment = mediaUpload.extend({
  mime: z.enum(["image/jpeg", "video/webm"]),
});
export type Attachment = z.infer<typeof attachment>;
export const photoTypes = ["image/jpeg", "image/png", "image/webp"];
export const videoTypes = ["video/mp4", "video/webm"];
