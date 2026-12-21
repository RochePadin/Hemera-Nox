import { z } from "zod";

const name = z.string().trim().min(1, "Enter your name.").max(100);
const password = z.string().min(15, "Use at least 15 characters.").max(128);
export const credentials = z.strictObject({
  email: z.email("Enter a valid email address.").max(254),
  password,
});
export const registration = credentials.extend({ name });
export const profile = z.strictObject({ name });
export const customerProfile = profile.extend({
  id: z.string().min(1).max(128),
  email: credentials.shape.email,
  role: z.literal("CUSTOMER"),
});
export const passwordChange = z.strictObject({
  currentPassword: z.string().min(1).max(128),
  newPassword: password,
  revokeOtherSessions: z.literal(true),
});

export const authActions = new Map<string, z.ZodType>([
  ["sign-up/email", registration],
  ["sign-in/email", credentials],
  ["update-user", profile],
  ["change-password", passwordChange],
  ["sign-out", z.strictObject({})],
]);
