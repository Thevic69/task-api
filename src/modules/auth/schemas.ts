import { z } from "zod";
import { nameSchema } from "../../lib/schemas.js";

const email = z.string().trim().toLowerCase().max(254).pipe(z.email());

export const registerBody = z.strictObject({
  email,
  password: z.string().min(8).max(128),
  name: nameSchema,
});

export const loginBody = z.strictObject({ email, password: z.string().min(1).max(128) });

export const refreshBody = z.strictObject({ refreshToken: z.string().min(1).max(200) });
