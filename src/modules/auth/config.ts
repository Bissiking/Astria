import type { NextAuthConfig } from "next-auth";
import { DEV_ONLY_SECTIONS, isSectionPath, isSectionEnabled } from "@/lib/sections";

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
      if (request.nextUrl.pathname === "/signin" || request.nextUrl.pathname === "/health") return true;
      // Les API renvoient leurs propres 401 JSON et contrôlent le compte actif.
      if (request.nextUrl.pathname.startsWith("/api/")) return true;
      // Sections Jeux et Musique coupées en production, conservées en dev :
      // un notFound() dans la page surviendrait après le démarrage du stream
      // (200 + page vide), d'où le 404 ici, avant le rendu.
      const path = request.nextUrl.pathname;
      const cutSection = DEV_ONLY_SECTIONS.find((section) => isSectionPath(path, section));
      if (cutSection && !isSectionEnabled(cutSection)) return new Response(null, { status: 404 });
      return Boolean(auth?.user);
    },
  },
} satisfies NextAuthConfig;
