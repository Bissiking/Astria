"use client";
import { saveFavorite } from "@/app/(app)/account/actions";
import { ActionForm } from "@/components/action-form";

export function FavoriteButton({ mediaType, externalId, scopeKey }: { mediaType: "movie" | "tv"; externalId: number; scopeKey: string }) {
  return <ActionForm action={saveFavorite} submitLabel="Garder dans mes favoris">
    <input type="hidden" name="mediaType" value={mediaType} />
    <input type="hidden" name="externalId" value={externalId} />
    <input type="hidden" name="scopeKey" value={scopeKey} />
  </ActionForm>;
}
