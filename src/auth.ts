import NextAuth from "next-auth";
import { DrizzleAdapter } from "@auth/drizzle-adapter";
import Credentials from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { z } from "zod";

import { authConfig } from "./auth.config";
import { db } from "./db";
import { users, accounts, sessions, verificationTokens } from "./db/schema";

const credentialsSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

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
      }
      return (token.sessionVersion ?? 0) === currentUser.sessionVersion ? token : null;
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
        const parsed = credentialsSchema.safeParse(raw);
        if (!parsed.success) return null;

        const { email, password } = parsed.data;
        const user = await db.query.users.findFirst({
          where: eq(users.email, email.toLowerCase()),
        });

        if (!user?.passwordHash) return null;

        const ok = await bcrypt.compare(password, user.passwordHash);
        if (!ok) return null;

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
