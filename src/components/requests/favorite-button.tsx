"use client";

import { useActionState } from "react";
import { Heart } from "lucide-react";
import { saveFavorite } from "@/app/(app)/account/actions";
import { Button } from "@/components/ui/button";

export function FavoriteButton({ mediaType, externalId, scopeKey, saved = false, compact = false }: {
  mediaType: "movie" | "tv"; externalId: number; scopeKey: string; saved?: boolean; compact?: boolean;
}) {
  const [state, action, pending] = useActionState(saveFavorite, { message: "" });
  return <form action={action}>
    <input type="hidden" name="mediaType" value={mediaType} />
    <input type="hidden" name="externalId" value={externalId} />
    <input type="hidden" name="scopeKey" value={scopeKey} />
    <input type="hidden" name="operation" value={saved ? "remove" : "save"} />
    <Button type="submit" variant={compact ? "ghost" : "outline"} size={compact ? "icon" : "lg"} className={compact ? undefined : "min-h-11 px-4"}
      aria-label={compact ? (saved ? "Retirer la saison des favoris" : "Ajouter la saison aux favoris") : undefined}
      aria-pressed={saved} disabled={pending}>
      <Heart size={16} aria-hidden className={saved ? "fill-current text-accent-foreground" : undefined} />{!compact && (saved ? "Dans les favoris" : "Favori")}
    </Button>
    <p role="status" className={state.error ? "mt-1 text-xs text-failure" : "sr-only"}>{state.message}</p>
  </form>;
}
