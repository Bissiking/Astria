"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/**
 * Recherche globale : soumission vers /search, raccourci clavier « / ».
 * Les résultats sont rendus côté serveur — pas d'appel API depuis ce composant.
 */
export function SearchInput({ className, placeholder, basePath = "/search" }: { className?: string; placeholder: string; basePath?: string }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState("");
  const [, startTransition] = useTransition();

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      const typing =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target?.isContentEditable;
      if (event.key === "/" && !typing) {
        event.preventDefault();
        inputRef.current?.focus();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  function submit(query: string) {
    const trimmed = query.trim();
    if (trimmed.length < 2) return;
    startTransition(() => router.push(`${basePath}?q=${encodeURIComponent(trimmed)}`));
  }

  return (
    <form
      role="search"
      className={cn("group relative w-full", className)}
      onSubmit={(event) => {
        event.preventDefault();
        submit(value);
      }}
    >
      <Search
        aria-hidden="true"
        className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground transition-colors group-focus-within:text-primary"
      />
      <Input
        ref={inputRef}
        type="search"
        value={value}
        onChange={(event) => setValue(event.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className="h-10 rounded-full border-border/80 bg-secondary/70 pl-9 pr-14 placeholder:text-muted-foreground/80 focus-visible:border-primary/50 focus-visible:bg-secondary"
      />
      <kbd
        aria-hidden="true"
        className="pointer-events-none absolute right-3 top-1/2 hidden -translate-y-1/2 rounded border border-border/80 bg-background/60 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground sm:block"
      >
        /
      </kbd>
    </form>
  );
}
