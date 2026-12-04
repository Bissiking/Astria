"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, LoaderCircle, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { FavoriteButton } from "@/components/requests/favorite-button";

type RequestPayload = {
  mediaType: "movie" | "tv";
  tmdbId: number;
  title: string;
  originalTitle?: string | null;
  year?: number | null;
  posterPath?: string | null;
  backdropPath?: string | null;
};

/**
 * Dépose une demande. En cas de succès, l'état est rechargé côté serveur
 * (la page réaffiche le statut réel issu de la base, jamais l'espoir du client).
 */
export function RequestButton({
  payload,
  label,
  disabledLabel,
  seasons,
  canRequestAll = true,
}: {
  payload: RequestPayload;
  label: string;
  disabledLabel: string;
  seasons?: { seasonNumber: number; name: string }[];
  canRequestAll?: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [allSelected, setAllSeasons] = useState(false);
  const [selectedSeason, setSeason] = useState(seasons?.[0]?.seasonNumber ?? 0);
  const allSeasons = allSelected && canRequestAll;
  const season = seasons?.some((s) => s.seasonNumber === selectedSeason) ? selectedSeason : seasons?.[0]?.seasonNumber ?? 0;
  const scopeKey = payload.mediaType === "movie" ? "film" : allSeasons ? "all" : `season:${season}`;

  function submit() {
    setError(null);
    startTransition(async () => {
      try {
        const response = await fetch("/api/requests", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mediaType: payload.mediaType, tmdbId: payload.tmdbId, allSeasons, requestedSeasons: payload.mediaType === "tv" && !allSeasons ? [season] : [] }),
        });

        const data = (await response.json().catch(() => null)) as {
          error?: { message?: string };
          request?: { status: string };
        };

        if (!response.ok) {
          const message = data?.error?.message ?? "La demande n'a pas pu être créée.";
          setError(message);
          toast.error(message);
          return;
        }

        toast.success("Demande envoyée", {
          description:
            data.request?.status === "APPROVED"
              ? "Approuvée automatiquement, elle rejoint la file de traitement."
              : "Elle est en attente d'approbation.",
        });
        router.refresh();
      } catch {
        const message = "Le serveur est injoignable, réessayez.";
        setError(message);
        toast.error(message);
      }
    });
  }

  return (
    <div className="flex w-full max-w-md flex-col gap-3">
      {payload.mediaType === "tv" ? <>
        {canRequestAll ? <label className="flex items-center justify-between gap-4 text-sm">
          Demander toutes les saisons
          <Switch checked={allSeasons} onCheckedChange={setAllSeasons} aria-label="Demander toutes les saisons" />
        </label> : null}
        {allSeasons ? <p className="text-xs text-pending">Priorité basse, y compris pour les VIP. Les saisons déjà demandées sont exclues.</p> : <label className="space-y-1 text-sm">
          <span>Saison à demander</span>
          <select className="form-input" value={season} onChange={(event) => setSeason(Number(event.target.value))}>
            {(seasons ?? []).map((s) => <option key={s.seasonNumber} value={s.seasonNumber}>{s.name}</option>)}
          </select>
        </label>}
      </> : null}
      <Button
        size="lg"
        className="gap-2"
        disabled={pending || (payload.mediaType === "tv" && !seasons?.length)}
        onClick={submit}
        aria-describedby={error ? "request-error" : undefined}
      >
        {pending ? (
          <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
        ) : (
          <Send aria-hidden="true" className="size-4" />
        )}
        {label}
      </Button>
      {error ? (
        <p id="request-error" role="alert" className="text-xs text-failure">
          {error}
        </p>
      ) : null}
      <p className="text-xs text-muted-foreground">{disabledLabel}</p>
      <FavoriteButton mediaType={payload.mediaType} externalId={payload.tmdbId} scopeKey={scopeKey} />
    </div>
  );
}

export function RequestedBadge({ label }: { label: string }) {
  return (
    <span className="inline-flex h-11 items-center gap-2 rounded-full border border-available/30 bg-available/10 px-5 text-sm font-semibold text-available">
      <Check aria-hidden="true" className="size-4" />
      {label}
    </span>
  );
}
