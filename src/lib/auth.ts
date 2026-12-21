import "server-only";
import {
  getServerSession,
  type DefaultSession,
  type NextAuthOptions,
} from "next-auth";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
import { beginLoginChallenge, verifyLoginCode } from "@/modules/auth/mfa";
import { canAccessAccount } from "@/modules/users/policy";
import { db } from "./db";

declare module "next-auth" {
  interface Session {
    user?: NonNullable<DefaultSession["user"]> & { id?: string };
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    mfa?: boolean;
    sessionId?: string;
    passwordVersion?: number;
  }
}

const googleClientId = process.env.GOOGLE_CLIENT_ID;
const googleClientSecret = process.env.GOOGLE_CLIENT_SECRET;
export const googleLoginEnabled = Boolean(googleClientId && googleClientSecret);

const sessionMaxAge = 8 * 60 * 60;

export const authOptions: NextAuthOptions = {
  secret: process.env.AUTH_SECRET,
  pages: { signIn: "/login", error: "/login" },
  session: { strategy: "jwt", maxAge: sessionMaxAge },
  providers: [
    Credentials({
      credentials: { otp: { label: "Sign-in code", type: "text" } },
      authorize: (credentials) => verifyLoginCode(credentials?.otp),
    }),
    ...(googleClientId && googleClientSecret
      ? [
          Google({
            clientId: googleClientId,
            clientSecret: googleClientSecret,
            checks: ["pkce", "state", "nonce"],
          }),
        ]
      : []),
  ],
  events: {
    async signOut({ token }) {
      if (token?.sessionId && token.sub)
        await db.webSession.deleteMany({
          where: { id: token.sessionId, userId: token.sub },
        });
    },
  },
  callbacks: {
    async signIn({ account, user, profile }) {
      if (account?.provider === "credentials") return true;
      if (
        account?.provider !== "google" ||
        !user.email ||
        !profile ||
        !("email_verified" in profile) ||
        profile.email_verified !== true
      )
        return false;

      try {
        const local = await db.user.findUnique({
          where: { email: user.email.trim().toLowerCase() },
        });
        if (!local || !canAccessAccount(local.status, local.role)) return false;
        await beginLoginChallenge(local);
        return "/login?step=otp";
      } catch {
        return "/login?error=CodeDelivery";
      }
    },
    async jwt({ token, account, user }) {
      if (account) {
        token.mfa = account.provider === "credentials";
        token.passwordVersion =
          user &&
          "passwordVersion" in user &&
          typeof user.passwordVersion === "number"
            ? user.passwordVersion
            : undefined;
        const passwordVersion = token.passwordVersion;
        if (token.mfa && token.sub && passwordVersion !== undefined) {
          const userId = token.sub;
          token.sessionId = await db.$transaction(async (tx) => {
            const [owner] = await tx.$queryRaw<{ passwordVersion: number }[]>`
              SELECT "passwordVersion" FROM "User" WHERE id=${userId}::uuid FOR SHARE`;
            if (owner?.passwordVersion !== passwordVersion) return undefined;
            const { id } = await tx.webSession.create({
              data: {
                userId,
                expiresAt: new Date(Date.now() + sessionMaxAge * 1000),
              },
              select: { id: true },
            });
            return id;
          });
        }
      }
      return token;
    },
    async session({ session, token }) {
      const registered =
        token.mfa && token.sub && token.sessionId
          ? await db.webSession.findUnique({
              where: {
                id: token.sessionId,
                userId: token.sub,
                expiresAt: { gt: new Date() },
              },
              select: {
                user: {
                  select: { passwordVersion: true, role: true, status: true },
                },
              },
            })
          : null;
      const account = registered?.user;
      if (
        account &&
        canAccessAccount(account.status, account.role) &&
        account.passwordVersion === token.passwordVersion &&
        session.user
      )
        session.user.id = token.sub;
      else delete session.user;
      return session;
    },
  },
};

export function auth() {
  return getServerSession(authOptions);
}
