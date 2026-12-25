import type { NextAuthConfig } from "next-auth";
import Google from "next-auth/providers/google";
import { NextResponse } from "next/server";

/**
 * Configuración base, segura para el runtime "edge" (middleware).
 * No incluye el adaptador de base de datos ni el proveedor de credenciales,
 * que requieren Node.js — esos viven en `src/auth.ts`.
 */
export const authConfig = {
  pages: {
    signIn: "/login",
  },
  providers: [
    // Solo se activa si las variables de entorno están presentes.
    ...(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
      ? [
          Google({
            clientId: process.env.GOOGLE_CLIENT_ID,
            clientSecret: process.env.GOOGLE_CLIENT_SECRET,
          }),
        ]
      : []),
  ],
  callbacks: {
    // Protege rutas privadas. Las rutas bajo /admin y /padres requieren sesión.
    authorized({ auth, request: { nextUrl } }) {
      const isLoggedIn = !!auth?.user;
      const path = nextUrl.pathname;
      if (!isLoggedIn && (path === "/padres" || path.startsWith("/padres/"))) {
        const login = new URL("/login", nextUrl);
        login.searchParams.set("next", `${path}${nextUrl.search}`);
        return NextResponse.redirect(login);
      }
      const isProtected = path.startsWith("/admin") || path.startsWith("/padres");
      return !isProtected || isLoggedIn;
    },
    jwt({ token, user }) {
      if (user) {
        token.id = user.id;
      }
      return token;
    },
    session({ session, token }) {
      if (token.id && session.user) {
        session.user.id = token.id as string;
      }
      return session;
    },
  },
} satisfies NextAuthConfig;
