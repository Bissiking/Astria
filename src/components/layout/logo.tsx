import Image from "next/image";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { APP_NAME } from "@/lib/brand";

export function LogoMark({ className }: { className?: string }) {
  return (
    <Image
      src="/logo.png"
      alt=""
      width={144}
      height={111}
      unoptimized
      className={cn("h-8 w-auto shrink-0 rounded-md", className)}
    />
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <Link
      href="/"
      className={cn("group flex items-center gap-1.5 rounded-lg", className)}
      aria-label={`${APP_NAME} — accueil`}
    >
      <LogoMark className="transition-transform duration-300 group-hover:-rotate-6" />
      <span className="font-display text-2xl font-bold tracking-tight">
        {APP_NAME}
      </span>
    </Link>
  );
}
