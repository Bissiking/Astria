import Link from "next/link";
import { cn } from "@/lib/utils";
import { APP_NAME } from "@/lib/brand";

/** Monogramme JellyWish : l'étincille du souhait posée sur une forme de méduse. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      aria-hidden="true"
      className={cn("size-8", className)}
      fill="none"
    >
      <rect x="1" y="1" width="30" height="30" rx="9" className="fill-primary/15" />
      <path
        d="M16 5.5c.9 5.2 3.4 8.6 9 9.5-5.6.9-8.1 4.3-9 9.5-.9-5.2-3.4-8.6-9-9.5 5.6-.9 8.1-4.3 9-9.5Z"
        className="fill-primary"
      />
      <circle cx="24.5" cy="8" r="1.6" className="fill-available" />
    </svg>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <Link
      href="/"
      className={cn("group flex items-center gap-2.5 rounded-lg", className)}
      aria-label={`${APP_NAME} — accueil`}
    >
      <LogoMark className="transition-transform duration-300 group-hover:-rotate-6" />
      <span className="font-display text-lg font-bold tracking-tight">
        {APP_NAME}
      </span>
    </Link>
  );
}
