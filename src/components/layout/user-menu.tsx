"use client";

import { signOut } from "next-auth/react";
import Link from "next/link";
import { ChevronDown, LogOut, ShieldCheck, User } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export type SessionUser = {
  name?: string | null;
  email?: string | null;
  image?: string | null;
  roles?: string[];
  isVip?: boolean;
};

function initials(name?: string | null, email?: string | null) {
  const source = name?.trim() || email?.trim() || "?";
  const parts = source.split(/[\s.@_-]+/).filter(Boolean);
  return parts.slice(0, 2).map((part) => part[0]?.toUpperCase()).join("");
}

export function UserMenu({
  user,
  admin,
  labels,
}: {
  user: SessionUser;
  /** Droit d'ouvrir /admin : affiche l'entrée dans ce menu. */
  admin: boolean;
  labels: { profile: string; admin: string; signOut: string };
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="flex items-center gap-2 rounded-full py-1 pl-1 pr-2 transition-colors hover:bg-secondary focus-visible:outline-2">
        <Avatar className="size-8 border border-border/60">
          {user.image ? <AvatarImage src={user.image} alt="" /> : null}
          <AvatarFallback className="bg-primary/20 text-xs font-semibold text-accent-foreground">
            {initials(user.name, user.email)}
          </AvatarFallback>
        </Avatar>
        <span className={`hidden max-w-28 truncate text-sm font-medium md:block ${user.isVip ? "text-amber-700 dark:text-[#D4AF37]" : "text-muted-foreground"}`}>
          {user.name ?? user.email}
        </span>
        <ChevronDown aria-hidden="true" className="size-3.5 text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuLabel className="flex flex-col gap-0.5">
          <span className={`truncate text-sm font-semibold ${user.isVip ? "text-amber-700 dark:text-[#D4AF37]" : "text-foreground"}`}>
            {user.name ?? user.email}
          </span>
          {user.email ? (
            <span className="truncate text-xs font-normal text-muted-foreground">{user.email}</span>
          ) : null}
          {user.roles?.length ? (
            <span className="mt-1 w-fit rounded-full bg-primary/15 px-2 py-0.5 text-[11px] font-medium text-accent-foreground">
              {user.roles.join(" · ")}
            </span>
          ) : null}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/account">
            <User aria-hidden="true" className="size-4" />
            {labels.profile}
          </Link>
        </DropdownMenuItem>
        {admin ? (
          <DropdownMenuItem asChild>
            <Link href="/admin">
              <ShieldCheck aria-hidden="true" className="size-4" />
              {labels.admin}
            </Link>
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onSelect={(event) => {
            event.preventDefault();
            void signOut({ callbackUrl: "/signin" });
          }}
          className="text-destructive focus:text-destructive"
        >
          <LogOut aria-hidden="true" className="size-4" />
          {labels.signOut}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
