import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { PrismaAdapter } from "@auth/prisma-adapter";
import bcrypt from "bcryptjs";
import { authIpDigest, emailDigest, loginAttemptAllowed, recordFailedLogin } from "./auth-rate-limit";
import { db } from "./db";
import { credentialsSchema } from "./users";

// Match the bcrypt cost used by createUser.
const dummyPasswordHash = "$2b$10$t8Z6Sv3oZ9aWOAB5XsKaOuw6cbaKpKIQgsg1tc0aGg6UyovNZWeIK";

export const { handlers, auth, signIn, signOut } = NextAuth({
  adapter: PrismaAdapter(db),
  session: { strategy: "jwt" },
  pages: { signIn: "/login" },
  providers: [
    Credentials({
      credentials: { email: {}, password: {} },
      async authorize(raw, request) {
        const parsed = credentialsSchema.safeParse(raw);
        if (!parsed.success) return null;
        const emailHmac = emailDigest(parsed.data.email);
        const ipHmac = authIpDigest(request?.headers.get("x-forwarded-for") ?? null);
        if (!(await loginAttemptAllowed(emailHmac, ipHmac))) return null;
        const user = await db.user.findUnique({
          where: { email: parsed.data.email },
          select: { id: true, email: true, name: true, status: true, passwordHash: true, sessionVersion: true },
        });
        const passwordMatches = await bcrypt.compare(parsed.data.password, user?.passwordHash ?? dummyPasswordHash);
        if (!user?.passwordHash || !passwordMatches || user.status !== "ACTIVE") {
          await recordFailedLogin(emailHmac, ipHmac);
          return null;
        }
        return { id: user.id, email: user.email, name: user.name, sessionVersion: user.sessionVersion };
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user?.id && "sessionVersion" in user) {
        token.sub = user.id;
        token.sessionVersion = user.sessionVersion;
      }
      if (!token.sub) return null;
      const account = await db.user.findUnique({
        where: { id: token.sub },
        select: { status: true, sessionVersion: true },
      });
      return account?.status === "ACTIVE" && account.sessionVersion === (token.sessionVersion ?? 0) ? token : null;
    },
    session({ session, token }) {
      if (token.sub) session.user.id = token.sub;
      return session;
    },
  },
});

export async function currentUserId(): Promise<string | null> {
  return (await auth())?.user?.id ?? null;
}
