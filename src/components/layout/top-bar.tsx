import { auth } from "@/modules/auth";
import { resolvePermissions } from "@/modules/permissions";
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

  const identity = { subject: session.user.sub, roles: session.user.roles };
  const user = {
    name: session.user.name ?? null,
    email: session.user.email ?? null,
    image: session.user.image ?? null,
    roles: session.user.roles,
  };

  const permissions = await resolvePermissions(identity);
  const links: NavLink[] = [
    { href: "/", label: t.nav.home },
    { href: "/requests", label: t.nav.requests },
  ];
  // Sections coupées en production (voir src/lib/sections.ts) : Musique et Jeux
  // n'apparaissent qu'avec `next dev`, en attente de Lidarr et RomM.
  if (isSectionEnabled("music")) links.push({ href: "/music", label: "Musique" });
  if (isSectionEnabled("games")) links.push({ href: "/games", label: "Jeux" });
  if (permissions.has("settings.manage") || permissions.has("admin") || permissions.has("requests.manageAll")) {
    links.push({ href: "/admin", label: t.nav.admin });
  }

  return (
    <header className="sticky top-0 z-40 border-b border-border/70 bg-background/85 backdrop-blur-xl">
      <div className="mx-auto flex min-h-16 max-w-[1600px] flex-wrap items-center gap-3 px-4 py-3 sm:gap-4 sm:px-6 lg:flex-nowrap lg:py-0">
        <Logo className="shrink-0" />

        <NavLinks links={links} className="hidden shrink-0 lg:flex" />

        <SearchInput
          className="order-last basis-full lg:order-none lg:min-w-36 lg:basis-auto lg:flex-1 lg:max-w-md"
          placeholder={t.search.placeholder}
        />

        <div className="ml-auto flex shrink-0 items-center gap-2">
          <UserMenu user={user} labels={{ profile: t.nav.profile, signOut: t.nav.signOut }} />
          <MobileNav
            links={links}
            user={user}
            labels={{ openMenu: t.nav.openMenu, closeMenu: t.nav.closeMenu, signOut: t.nav.signOut }}
          />
        </div>
      </div>
    </header>
  );
}
