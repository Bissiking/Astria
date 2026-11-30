import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { CarouselRow } from "@/components/home/carousel-row";
import type { ReactNode } from "react";

export function Carousel({
  title,
  href,
  children,
}: {
  title: string;
  href?: string;
  children: ReactNode;
}) {
  return (
    <section className="space-y-3">
      <div className="flex items-end justify-between gap-4">
        <h2 className="font-display text-lg font-semibold tracking-tight sm:text-xl">{title}</h2>
        {href ? (
          <Link
            href={href}
            className="inline-flex items-center gap-1 rounded-md px-1 text-sm text-muted-foreground transition-colors hover:text-foreground"
          >
            Tout voir
            <ArrowRight aria-hidden="true" className="size-3.5" />
          </Link>
        ) : null}
      </div>
      <CarouselRow>{children}</CarouselRow>
    </section>
  );
}
