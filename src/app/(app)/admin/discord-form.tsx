"use client";

import { useActionState, useState } from "react";
import Image from "next/image";
import { Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { customize, type Embed } from "@/modules/notifications/discord/embed";
import type { Config } from "@/modules/notifications/discord/config";
import { discordAction } from "./discord-actions";

type Options = Omit<Config, "secret">;

function Preview({ card }: { card: Embed }) {
  return <div className="rounded-lg bg-[#313338] p-3 text-[#dbdee1] sm:p-4">
    <div className="mb-2 flex items-center gap-2 text-sm">
      <span className="grid size-7 place-items-center rounded-full bg-[#b79aff] font-display font-bold text-[#211537]">A</span>
      <strong className="text-white">Astria</strong>
      <span className="rounded bg-[#5865f2] px-1 text-[10px] font-semibold text-white">APP</span>
    </div>
    <div className="rounded border-l-4 bg-[#2b2d31] p-3 text-[13px] leading-relaxed wrap-anywhere sm:ml-9"
      style={{ borderColor: "#" + card.color.toString(16) }}>
      {card.thumbnail && <Image unoptimized width={64} height={96} className="float-right mb-2 ml-3 h-auto w-12 rounded sm:w-16" src={card.thumbnail.url} alt="" />}
      <p className="text-xs font-semibold text-white">{card.author.name}</p>
      <a href={card.url} target="_blank" rel="noopener noreferrer" className="mt-1 block text-base font-semibold text-[#58bfff] hover:underline">{card.title}</a>
      {card.description && <p className="mt-1">{card.description}</p>}
      <dl className="clear-both flex flex-wrap gap-x-6 gap-y-2 pt-3">
        {card.fields.map(field => <div key={field.name}><dt className="font-semibold text-white">{field.name}</dt><dd>{field.value}</dd></div>)}
      </dl>
      {card.image && <Image unoptimized loading="eager" width={780} height={439} className="mt-3 aspect-video h-auto w-full rounded object-cover" src={card.image.url} alt="" />}
      <p className="mt-3 text-xs font-medium">{card.footer.text}</p>
    </div>
  </div>;
}

export function DiscordForm({ options, configured, samples }: {
  options: Options; configured: boolean; samples: Record<"movie" | "tv", Embed>;
}) {
  const [values, setValues] = useState(options);
  const [sample, setSample] = useState<"movie" | "tv">(options.movie ? "movie" : "tv");
  const [webhook, setWebhook] = useState("");
  const [state, action, pending] = useActionState(async (previous: { message: string; error?: boolean }, form: FormData) => {
    const result = await discordAction(previous, form);
    if (!result.error) {
      setWebhook("");
      if (form.get("intent") === "remove") setValues(current => ({ ...current, enabled: false }));
    }
    return result;
  }, { message: "" });
  const changed = !!webhook || Object.keys(options).some(k => values[k as keyof Options] !== options[k as keyof Options]);
  const option = (name: keyof Options, label: string) => <label className="flex min-h-9 cursor-pointer items-center gap-2 text-sm">
    <input type="checkbox" className="size-4 accent-primary" name={name} checked={values[name]}
      onChange={event => setValues({...values, [name]: event.target.checked})} />{label}
  </label>;
  return <form action={action} className="grid min-w-0 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-10">
    <fieldset className="min-w-0 space-y-4" disabled={pending}>
      <div>
        <label className="form-label">URL du webhook
          <input type="password" autoComplete="new-password" name="webhook" maxLength={320} value={webhook}
            onChange={e => setWebhook(e.target.value)} className="form-input placeholder:text-muted-foreground"
            placeholder={configured ? "Webhook enregistré · laisser vide pour le conserver" : "https://discord.com/api/webhooks/…"} />
        </label>
        <p className="mt-2 text-xs leading-relaxed text-muted-foreground">Dans Discord, ouvrez les paramètres du salon, puis Intégrations → Webhooks. L’adresse est chiffrée en base.</p>
      </div>
      <div className="border-y border-border py-3">
        {option("enabled","Annoncer les nouveautés Jellyfin")}
        <div className="flex flex-wrap gap-x-6">{option("movie","Films")}{option("tv","Séries")}</div>
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">Une annonce par titre de la bibliothèque globale, dès le premier épisode pour une série. Les titres déjà indexés restent silencieux.</p>
      </div>
      <fieldset>
        <legend className="text-sm font-semibold">Contenu du message</legend>
        <div className="mt-1 flex flex-wrap gap-x-5">{option("artwork","Visuels")}{option("synopsis","Synopsis")}{option("rating","Note TMDB")}</div>
      </fieldset>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" name="intent" value="save" size="lg">{pending ? "En cours…" : "Enregistrer Discord"}</Button>
        {configured && <Button type="submit" name="intent" value="remove" variant="ghost"
          onClick={e => { if (!window.confirm("Supprimer le webhook et désactiver les annonces Discord ?")) e.preventDefault(); }}>Supprimer le webhook</Button>}
      </div>
      <p role="status" className={state.error ? "text-sm text-failure" : "text-sm text-available"}>{state.message}</p>
    </fieldset>
    <div className="min-w-0">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-semibold">Aperçu Discord</h4>
        <div className="flex rounded-lg bg-background p-1">
          {(["movie","tv"] as const).map(type => <button key={type} type="button" aria-pressed={sample === type}
            className="cursor-pointer rounded-md px-3 py-1.5 text-xs text-muted-foreground aria-pressed:bg-accent aria-pressed:text-accent-foreground"
            onClick={() => setSample(type)}>{type === "movie" ? "Film" : "Série"}</button>)}
        </div>
      </div>
      <input type="hidden" name="sample" value={sample} />
      <Preview card={customize(samples[sample],values)} />
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Button type="submit" name="intent" value="test" variant="outline" disabled={!configured || changed || pending}>
          <Send size={14} /> Envoyer un test
        </Button>
        <p className="min-w-36 flex-1 text-xs text-muted-foreground">{!configured || changed ? "Enregistrez avant de tester." : "Publie cet exemple dans le salon avec la mention TEST."}</p>
      </div>
    </div>
  </form>;
}
