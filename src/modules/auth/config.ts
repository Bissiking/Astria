import type { NextAuthConfig } from "next-auth";

/**
 * Configuration de base, sans provider ni accès base de données :
 * elle est importée par le proxy (protection des routes) et par
 * l'instance complète de NextAuth.
 */
export const authConfig = {
  trustHost: true,
  providers: [],
  session: {
    strategy: "jwt",
    maxAge: 60 * 60 * 24 * 30,
  },
  pages: {
    signIn: "/signin",
    error: "/signin",
  },
  callbacks: {
    authorized({ auth, request }) {
      if (request.nextUrl.pathname === "/signin") return true;
      // Les API renvoient leurs propres 401 JSON et contrôlent le compte actif.
      if (request.nextUrl.pathname.startsWith("/api/")) return true;
      // Section Jeux coupée en production, conservée en dev : un notFound()
      // dans la page surviendrait après le démarrage du stream (200 + page vide).
      if (request.nextUrl.pathname === "/games" && process.env.NODE_ENV === "production") {
        return new Response(null, { status: 404 });
      }
      return Boolean(auth?.user);
    },
  },
} satisfies NextAuthConfig;
