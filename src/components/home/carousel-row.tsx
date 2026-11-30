"use client";

import { useRef, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

/** Rangée horizontale à défilement, avec flèches sur desktop. */
export function CarouselRow({ children, className }: { children: ReactNode; className?: string }) {
  const scrollerRef = useRef<HTMLDivElement>(null);

  function scrollBy(direction: 1 | -1) {
    const node = scrollerRef.current;
    if (!node) return;
    node.scrollBy({ left: direction * Math.round(node.clientWidth * 0.8), behavior: "smooth" });
  }

  return (
    <div className="group/row relative">
      <div
        ref={scrollerRef}
        className={cn(
          "scrollbar-none flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-smooth pb-1 sm:gap-4",
          className,
        )}
      >
        {children}
      </div>

      <button
        type="button"
        aria-label="Défiler vers la gauche"
        onClick={() => scrollBy(-1)}
        className="absolute -left-3 top-[38%] hidden size-9 -translate-y-1/2 place-items-center rounded-full border border-border/70 bg-popover/95 text-foreground opacity-0 shadow-lg transition-opacity duration-200 hover:bg-accent group-hover/row:opacity-100 lg:grid"
      >
        <ChevronLeft aria-hidden="true" className="size-4" />
      </button>
      <button
        type="button"
        aria-label="Défiler vers la droite"
        onClick={() => scrollBy(1)}
        className="absolute -right-3 top-[38%] hidden size-9 -translate-y-1/2 place-items-center rounded-full border border-border/70 bg-popover/95 text-foreground opacity-0 shadow-lg transition-opacity duration-200 hover:bg-accent group-hover/row:opacity-100 lg:grid"
      >
        <ChevronRight aria-hidden="true" className="size-4" />
      </button>
    </div>
  );
}
