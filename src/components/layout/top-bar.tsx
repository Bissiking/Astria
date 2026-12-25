import { christmasOpen } from "@/lib/christmas";
import { SeasonExpiry } from "./season-expiry";
import { auth } from "@/modules/auth";
import { db } from "@/lib/db";
import { isVip } from "@/modules/requests/policy";
import { can } from "@/modules/permissions";
import { getDictionary } from "@/lib/i18n";
import { Logo } from "@/components/layout/logo";
import { MobileNav } from "@/components/layout/mobile-nav";
import { NavLinks, type NavLink } from "@/components/layout/nav-links";
import { SearchInput } from "@/components/layout/search-input";
import { UserMenu } from "@/components/layout/user-menu";
import { isSectionEnabled } from "@/lib/sections";

/**
 * Barre de navigation unique : identité, recherche globale, sections, compte.
 * Les entrées de navigation sont calculées côté serveur à partir des permissions.
 */
export async function TopBar() {
  const t = getDictionary();
  const session = await auth();
  if (!session?.user?.sub) return null;

  const profile = await db.user.findUnique({ where: { subject: session.user.sub }, select: { name: true, nickname: true, roles: true, isVip: true, christmasMode: true } });
  const roles = profile?.roles ?? [];
  const identity = { subject: session.user.sub, roles };
  const user = {
    name: profile?.name ?? profile?.nickname ?? session.user.name ?? null,
    email: session.user.email ?? null,
    image: session.user.image ?? null,
    roles,
    isVip: isVip(roles, profile?.isVip ?? false),
    christmasMode: christmasOpen() && !!profile?.christmasMode,
  };

  const links: NavLink[] = [
    { href: "/", label: t.nav.home },
    { href: "/pour-vous", label: "Pour vous" },
    { href: "/films", label: "Films" },
    { href: "/series", label: "Séries" },
    { href: "/requests", label: t.nav.requests },
  ];
  // Sections coupées en production (voir src/lib/sections.ts) : Musique et Jeux
  // n'apparaissent qu'avec `next dev`, en attente de Lidarr et RomM.
  if (isSectionEnabled("music")) links.push({ href: "/music", label: "Musique" });
  if (isSectionEnabled("games")) links.push({ href: "/games", label: "Jeux" });
  const [manageSettings, isAdmin, manageAll] = await Promise.all([
    can(identity, "settings.manage"),
    can(identity, "admin"),
    can(identity, "requests.manageAll"),
  ]);
  // L'administration vit dans le menu du compte, pas dans la barre de navigation.
  const canOpenAdmin = manageSettings || isAdmin || manageAll;

  return (
    <header data-christmas={user.christmasMode || undefined} className="sticky top-0 z-40 border-b border-border/70 bg-background/85 backdrop-blur-xl">
      {christmasOpen() && <SeasonExpiry />}
      <div className="portal-shell flex min-h-16 flex-wrap items-center gap-3 py-3 sm:gap-4 lg:min-h-[76px] lg:flex-nowrap lg:gap-3 xl:gap-6 lg:py-0">
        <Logo className="shrink-0" />

        <NavLinks links={links} className="hidden shrink-0 lg:flex" />

        <SearchInput
          className="order-last basis-full lg:order-none lg:ml-auto lg:min-w-36 lg:max-w-74 lg:basis-auto"
          placeholder={t.search.placeholder}
        />

        <div className="ml-auto flex shrink-0 items-center gap-2 lg:ml-0">
          <UserMenu
            user={user}
            admin={canOpenAdmin}
            labels={{ profile: t.nav.profile, admin: t.nav.admin, signOut: t.nav.signOut }}
          />
          <MobileNav
            links={links}
            user={user}
            admin={canOpenAdmin}
            labels={{ openMenu: t.nav.openMenu, closeMenu: t.nav.closeMenu, admin: t.nav.admin, signOut: t.nav.signOut }}
          />
        </div>
      </div>
    </header>
  );
}
