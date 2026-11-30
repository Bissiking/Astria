import { z } from "zod";
import { db } from "@/lib/db";
import { badRequest, conflict } from "@/lib/api";
import { tmdb } from "@/modules/tmdb/client";
import { arrJson, integrationSettings, type ArrKind } from "./config";
import { tvDetails } from "@/modules/tmdb";
import { musicDetails } from "@/modules/music";

const remoteSchema = z.looseObject({
  id: z.number().int().optional(),
  tmdbId: z.number().int().optional(),
  tvdbId: z.number().int().optional(),
  foreignAlbumId: z.string().optional(),
  title: z.string(),
  artist: z.looseObject({ artistName: z.string().optional() }).optional(),
  seasons: z.array(z.looseObject({ seasonNumber: z.number().int(), monitored: z.boolean().optional() })).optional(),
});

/** Envoi explicite d'une demande approuvée ; aucun grab tant que la recherche n'est pas activée. */
export async function dispatchRequest(id: string, actorUserId: string): Promise<void> {
  const request = await db.request.findUniqueOrThrow({ where: { id } });
  if (request.status !== "APPROVED" && !(request.status === "ERROR" && request.decision && ["AUTO_APPROVED", "MANUAL_APPROVED"].includes(request.decision))) throw conflict("Seule une demande approuvée peut être envoyée.");
  const kind: ArrKind = request.mediaType === "MOVIE" ? "RADARR" : request.mediaType === "ALBUM" ? "LIDARR" : "SONARR";
  const settings = await integrationSettings(kind);
  if (!settings) throw badRequest("Configurez d’abord le profil et le dossier du service.");
  const claimed = await db.request.updateMany({ where: { id, status: request.status }, data: { status: "SEARCHING" } });
  if (!claimed.count) throw conflict("Demande déjà en cours de traitement.");
  try {
    let remoteId: number | undefined;
    if (kind === "RADARR") {
      const existing = z.array(remoteSchema).parse(await arrJson<unknown>(kind, `movie?tmdbId=${request.tmdbId}`)).find((r) => r.tmdbId === request.tmdbId);
      if (existing?.id) {
        remoteId = existing.id;
        await arrJson(kind, `movie/${remoteId}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...existing, monitored: true }) });
        if (settings.searchOnAdd) await arrJson(kind, "command", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: "MoviesSearch", movieIds: [remoteId] }) });
      } else {
        const lookup = z.array(remoteSchema).parse(await arrJson<unknown>(kind, `movie/lookup?term=tmdb:${request.tmdbId}`)).find((r) => r.tmdbId === request.tmdbId);
        if (!lookup) throw badRequest("Film introuvable dans Radarr");
        const added = remoteSchema.parse(await arrJson(kind, "movie", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...lookup, id: undefined, qualityProfileId: settings.qualityProfileId, rootFolderPath: settings.rootFolderPath, monitored: true, minimumAvailability: "released", addOptions: { searchForMovie: settings.searchOnAdd } }) }));
        if (!added.id) throw badRequest("Identifiant Radarr manquant");
        remoteId = added.id;
      }
    } else if (kind === "SONARR") {
      const ids = await tmdb().get<{ tvdb_id?: number | null }>(`/tv/${request.tmdbId}/external_ids`);
      if (!ids.tvdb_id) throw badRequest("Cette série n’a pas d’identifiant TVDB");
      const existing = z.array(remoteSchema).parse(await arrJson<unknown>(kind, `series?tvdbId=${ids.tvdb_id}`)).find((r) => r.tvdbId === ids.tvdb_id);
      const resource = existing ?? z.array(remoteSchema).parse(await arrJson<unknown>(kind, `series/lookup?term=tvdb:${ids.tvdb_id}`)).find((r) => r.tvdbId === ids.tvdb_id);
      if (!resource) throw badRequest("Série introuvable dans Sonarr");
      const requestedSeasons = request.requestedSeasons.length ? request.requestedSeasons : (await tvDetails(request.tmdbId)).seasons.map((s) => s.seasonNumber);
      if (!requestedSeasons.length) throw badRequest("Aucune saison disponible pour cette série.");
      if (requestedSeasons.some((n) => !(resource.seasons ?? []).some((s) => s.seasonNumber === n))) throw badRequest("Certaines saisons ne sont pas encore connues de Sonarr. Réessayez plus tard.");
      const seasons = (resource.seasons ?? []).map((s) => ({ ...s, monitored: requestedSeasons.includes(s.seasonNumber) || Boolean(existing && s.monitored) }));
      const remote = remoteSchema.parse(await arrJson(kind, existing?.id ? `series/${existing.id}` : "series", {
        method: existing?.id ? "PUT" : "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...resource, ...(existing ? {} : { id: undefined, qualityProfileId: settings.qualityProfileId, rootFolderPath: settings.rootFolderPath, seasonFolder: true, seriesType: "standard" }), monitored: true, seasons, addOptions: { searchForMissingEpisodes: false, searchForCutoffUnmetEpisodes: false } }),
      }));
      if (!remote.id) throw badRequest("Identifiant Sonarr manquant");
      remoteId = remote.id;
      if (settings.searchOnAdd) for (const seasonNumber of requestedSeasons) await arrJson(kind, "command", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: "SeasonSearch", seriesId: remoteId, seasonNumber }) });
    } else {
      // LIDARR — album de musique (identifiant de catalogue Deezer dans tmdbId).
      const details = await musicDetails(request.tmdbId);
      const term = `album:"${details.title}" artist:"${details.artist}"`;
      const lookup = z.array(remoteSchema).parse(await arrJson<unknown>(kind, `album/lookup?term=${encodeURIComponent(term)}`));
      const resource = lookup.find((r) => r.title?.toLowerCase() === details.title.toLowerCase()) ?? lookup[0];
      if (!resource) throw badRequest("Album introuvable dans Lidarr");
      // Un `id` présent signifie que l'album est déjà suivi : on met à jour, sinon on ajoute.
      const existingId = resource.id && resource.id > 0 ? resource.id : undefined;
      const added = remoteSchema.parse(await arrJson(kind, existingId ? `album/${existingId}` : "album", {
        method: existingId ? "PUT" : "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...resource, ...(existingId ? {} : { id: undefined, qualityProfileId: settings.qualityProfileId, rootFolderPath: settings.rootFolderPath, monitored: true, albumType: "album", addOptions: { addType: "automatic", searchForMissingAlbums: settings.searchOnAdd } }), monitored: true }),
      }));
      if (!added.id) throw badRequest("Identifiant Lidarr manquant");
      remoteId = added.id;
      if (settings.searchOnAdd && !existingId) await arrJson(kind, "command", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: "AlbumSearch", albumIds: [remoteId] }) });
    }
    await db.$transaction([
      db.request.update({ where: { id }, data: kind === "RADARR" ? { radarrMovieId: remoteId } : kind === "SONARR" ? { sonarrSeriesId: remoteId } : {} }),
      db.requestStatusHistory.create({ data: { requestId: id, fromStatus: request.status, toStatus: "SEARCHING", actorUserId, message: `Ajouté à ${kind === "RADARR" ? "Radarr" : kind === "SONARR" ? "Sonarr" : "Lidarr"}${settings.searchOnAdd ? " · recherche lancée" : " · en attente de recherche par le service"}` } }),
      db.workflowTask.updateMany({ where: { requestId: id, kind: "SEARCH_RELEASE", status: "PENDING" }, data: { status: "DONE" } }),
      db.auditLog.create({ data: { actorUserId, action: "request.dispatch", target: id, metadata: { kind, remoteId } } }),
    ]);
  } catch (error) {
    await db.request.updateMany({ where: { id, status: "SEARCHING" }, data: { status: "ERROR" } });
    throw error;
  }
}