import { DefaultSession } from "next-auth";

declare module "next-auth" {
  interface Session {
    accountVerification?: { provider: string; authenticatedAt: number };
    user: {
      id: string;
    } & DefaultSession["user"];
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    id?: string;
    accountVerification?: { provider: string; authenticatedAt: number };
  }
}
