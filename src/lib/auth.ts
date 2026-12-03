import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import { PrismaAdapter } from "@auth/prisma-adapter";
import { prisma } from "@/lib/prisma";
import { grantWelcomeBonus } from "@/lib/credits";

export const { handlers, auth, signIn, signOut } = NextAuth({
  adapter: PrismaAdapter(prisma),
  providers: [Google],
  session: { strategy: "jwt" },
  events: {
    // Se dispara solo la primera vez que el usuario se registra.
    async createUser({ user }) {
      if (user.id) await grantWelcomeBonus(user.id);
    },
  },
  callbacks: {
    async jwt({ token, user }) {
      if (user?.id) token.uid = user.id;
      if (token.uid) {
        const u = await prisma.user.findUnique({
          where: { id: token.uid as string },
          select: { role: true, permissions: true },
        });
        token.role = u?.role ?? "USER";
        token.permissions = u?.permissions ?? [];
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.id = token.uid as string;
        session.user.role = (token.role as "USER" | "ADMIN") ?? "USER";
        session.user.permissions = (token.permissions as string[]) ?? [];
      }
      return session;
    },
  },
});
