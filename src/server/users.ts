import bcrypt from "bcryptjs";
import { z } from "zod";
import { db } from "./db";
import { badRequest } from "./errors";

export const credentialsSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(8).max(100),
});

export async function createUser(input: { email: string; password: string; name?: string }) {
  const { email, password } = credentialsSchema.parse(input);
  if (await db.user.findUnique({ where: { email } })) throw badRequest("Email is already registered");
  const passwordHash = await bcrypt.hash(password, 10);
  const user = await db.user.create({
    data: { email, passwordHash, name: input.name?.trim() || null, progress: { create: {} } },
  });
  return { id: user.id, email: user.email };
}
