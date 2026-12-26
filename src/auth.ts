import NextAuth from "next-auth";
import { DrizzleAdapter } from "@auth/drizzle-adapter";
import Credentials from "next-auth/providers/credentials";
import { eq } from "drizzle-orm";

import { authConfig } from "./auth.config";
import { db } from "./db";
import { users, accounts, sessions, verificationTokens } from "./db/schema";
import { credentialsInputSchema, verifyPasswordCredentials } from "./lib/credentials";

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  adapter: DrizzleAdapter(db, {
    usersTable: users,
    accountsTable: accounts,
    sessionsTable: sessions,
    verificationTokensTable: verificationTokens,
  }),
  // Estrategia JWT: necesaria para el proveedor de credenciales.
  session: { strategy: "jwt" },
  callbacks: {
    ...authConfig.callbacks,
    async jwt(args) {
      const token = authConfig.callbacks.jwt(args);
      if (typeof token.id !== "string") return null;

      const currentUser = await db.query.users.findFirst({
        columns: { sessionVersion: true },
        where: eq(users.id, token.id),
      });
      if (!currentUser) return null;

      if (args.user) {
        // La versión del login por contraseña viene de la misma lectura que su hash.
        // Si hubo un reinicio durante esa verificación, no emitas una sesión nueva.
        const suppliedVersion = "sessionVersion" in args.user ? args.user.sessionVersion : undefined;
        token.sessionVersion = suppliedVersion ?? currentUser.sessionVersion;
        token.accountVerification = args.account?.provider === "google"
          ? { provider: "google", authenticatedAt: Date.now() }
          : undefined;
      }
      return (token.sessionVersion ?? 0) === currentUser.sessionVersion ? token : null;
    },
    session(args) {
      const session = authConfig.callbacks.session(args);
      const verification = args.token.accountVerification;
      if (verification && typeof verification === "object" &&
        "provider" in verification && verification.provider === "google" &&
        "authenticatedAt" in verification && typeof verification.authenticatedAt === "number") {
        session.accountVerification = { provider: "google", authenticatedAt: verification.authenticatedAt };
      }
      return session;
    },
  },
  providers: [
    ...authConfig.providers,
    Credentials({
      credentials: {
        email: { label: "Correo", type: "email" },
        password: { label: "Contraseña", type: "password" },
      },
      async authorize(raw) {
        const parsed = credentialsInputSchema.safeParse(raw);
        if (!parsed.success) return null;

        const user = await verifyPasswordCredentials(
          parsed.data.email,
          parsed.data.password
        );
        if (!user) return null;

        return {
          id: user.id,
          name: user.name,
          email: user.email,
          image: user.image,
          sessionVersion: user.sessionVersion,
        };
      },
    }),
  ],
});
