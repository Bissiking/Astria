"use client";

import { useState } from "react";
import Link from "next/link";
import { signOut } from "next-auth/react";
import { LogOut, Menu, ShieldCheck, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Logo } from "@/components/layout/logo";
import { NavLinks, type NavLink } from "@/components/layout/nav-links";
import type { SessionUser } from "@/components/layout/user-menu";

export function MobileNav({
  links,
  user,
  admin,
  labels,
}: {
  links: NavLink[];
  user: SessionUser;
  /** Droit d'ouvrir /admin : affiche l'entrée dans ce menu. */
  admin: boolean;
  labels: { openMenu: string; closeMenu: string; admin: string; signOut: string };
}) {
  const [open, setOpen] = useState(false);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="ghost" size="icon" className="lg:hidden" aria-label={labels.openMenu}>
          <Menu aria-hidden="true" className="size-5" />
        </Button>
      </SheetTrigger>
      <SheetContent side="right" className="flex w-72 flex-col gap-6 border-l-border/60 bg-popover">
        <SheetHeader className="flex-row items-center justify-between space-y-0">
          <SheetTitle asChild>
            <Logo />
          </SheetTitle>
          <Button variant="ghost" size="icon" aria-label={labels.closeMenu} onClick={() => setOpen(false)}>
            <X aria-hidden="true" className="size-4" />
          </Button>
        </SheetHeader>

        <NavLinks
          links={links}
          className="flex-col items-stretch gap-1"
          onNavigate={() => setOpen(false)}
        />

        <div className="mt-auto space-y-3 border-t border-border/60 pt-4">
          <p className={`truncate px-1 text-sm font-medium ${user.isVip ? "text-amber-700 dark:text-[#D4AF37]" : ""}`}>{user.name ?? user.email}</p>
          {admin ? (
            <Button
              variant="ghost"
              className="w-full justify-start gap-2 px-2"
              asChild
              onClick={() => setOpen(false)}
            >
              <Link href="/admin">
                <ShieldCheck aria-hidden="true" className="size-4" />
                {labels.admin}
              </Link>
            </Button>
          ) : null}
          <Button
            variant="outline"
            className="w-full justify-start gap-2 border-border/60 bg-transparent"
            onClick={() => void signOut({ callbackUrl: "/signin" })}
          >
            <LogOut aria-hidden="true" className="size-4" />
            {labels.signOut}
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
