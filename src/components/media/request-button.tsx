"use client";

import { useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Bell, Check, LoaderCircle, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

export function RequestButton({ mediaType, tmdbId, season, allSeasons = false, label = "Demander", secondary = false, compact = false }: {
  mediaType: "movie" | "tv";
  tmdbId: number;
  season?: number;
  allSeasons?: boolean;
  label?: string;
  secondary?: boolean;
  compact?: boolean;
}) {
  const router = useRouter();
  const id = useId();
  const inFlight = useRef(false);
  const [pending, startTransition] = useTransition();
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function submit() {
    if (inFlight.current) return;
    inFlight.current = true;
    setError(null);
    startTransition(async () => {
      try {
        const response = await fetch("/api/requests", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mediaType, tmdbId, allSeasons, requestedSeasons: season ? [season] : [] }),
          signal: AbortSignal.timeout(35_000),
        });
        const data = await response.json().catch(() => null) as { error?: { message?: string }; request?: { status: string } } | null;
        if (!response.ok) {
          setError(data?.error?.message ?? "La demande n’a pas pu être créée.");
          if (response.status === 409) router.refresh();
          return;
        }
        setSent(true);
        toast.success("Demande envoyée", { description: data?.request?.status === "APPROVED" ? "Approuvée automatiquement." : "Suivez-la dans Mes demandes." });
        router.refresh();
      } catch {
        setError("Le serveur est injoignable. Réessayez.");
      } finally {
        inFlight.current = false;
      }
    });
  }

  if (sent) return <span role="status" className="inline-flex items-center gap-2 text-sm font-medium text-pending"><Bell size={15} aria-hidden /> Demande envoyée</span>;
  return <div className="min-w-0">
    <Button size={compact ? "sm" : "lg"} className={compact ? "min-h-9" : "min-h-11 px-4"} variant={secondary ? "outline" : "default"} disabled={pending} onClick={submit} aria-describedby={error ? id : undefined}>
      {pending ? <LoaderCircle aria-hidden className="size-4 animate-spin" /> : <Plus aria-hidden className="size-4" />}
      {label}
    </Button>
    {error && <p id={id} role="alert" className="mt-1 text-xs text-failure">{error}</p>}
  </div>;
}

export function RequestedBadge({ label }: { label: string }) {
  return <span className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-available/30 bg-available/10 px-4 text-sm font-semibold text-available">
    <Check aria-hidden className="size-4" />{label}
  </span>;
}
