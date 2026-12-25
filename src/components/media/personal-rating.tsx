"use client";

import { useActionState, useState } from "react";
import { Star, LockKeyhole, Globe } from "lucide-react";
import { rate } from "@/app/(app)/account/actions";
import type { Ref } from "@/modules/taste/media";

export function PersonalRating({ mediaType, tmdbId, mine }: Ref & { mine: { stars: number; isPublic: boolean } | null }) {
  const [state, action, pending] = useActionState(rate, { message: "" });
  const [preview, setPreview] = useState(0);
  return <form action={action} className="border-y border-border py-3">
    <input type="hidden" name="mediaType" value={mediaType} />
    <input type="hidden" name="tmdbId" value={tmdbId} />
    <fieldset disabled={pending} className="flex flex-wrap items-center gap-x-4 text-sm disabled:opacity-60">
      <legend className="sr-only">Ma note</legend>
      <strong>Ma note{mine && " · " + mine.stars + "/5"}</strong>
      <div className="flex" onMouseLeave={() => setPreview(0)}>
        {[1,2,3,4,5].map(n => <button key={n} name="value" value={n} aria-label={n + " sur 5"}
          aria-pressed={mine?.stars === n} onMouseEnter={() => setPreview(n)} onFocus={() => setPreview(n)} onBlur={() => setPreview(0)}
          className="grid h-11 w-9 cursor-pointer place-items-center text-amber-300">
          <Star size={22} fill={n <= (preview || mine?.stars || 0) ? "currentColor" : "none"} />
        </button>)}
      </div>
      <span className="flex items-center gap-1 text-muted-foreground">{mine?.isPublic ? <><Globe size={14} /> Publique</> :
        <><LockKeyhole size={14} /> {mine ? "Privée" : "Privée par défaut"}</>}</span>
      {mine && <><button className="portal-link min-h-10" name="value" value={mine.isPublic ? "private" : "public"}>
        {mine.isPublic ? "Rendre privée" : "Rendre publique"}</button>
        <button className="min-h-10 cursor-pointer text-muted-foreground hover:text-failure" name="value" value="remove">Supprimer ma note</button></>}
    </fieldset>
    <p role="status" className={state.error ? "text-sm text-failure" : "sr-only"}>{state.message}</p>
  </form>;
}
