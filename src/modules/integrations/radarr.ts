import { z } from "zod";
import { db } from "@/lib/db";
import { HttpError } from "@/lib/api";
import { arrJson } from "./config";

const moviesSchema = z.array(z.object({
  id: z.number().int().positive(),
  tmdbId: z.number().int().nonnegative().max(2_147_483_647),
  hasFile: z.boolean().nullish(),
  movieFileId: z.number().int().nonnegative().nullish(),
  movieFile: z.object({ id: z.number().int().positive(), dateAdded: z.string().nullish() }).nullish(),
}).refine((movie) => movie.hasFile != null || movie.movieFileId != null || movie.movieFile != null)
  .transform((movie) => ({ ...movie, hasFile: movie.hasFile ?? Boolean(movie.movieFile?.id || movie.movieFileId) })));
const queueSchema = z.object({
  page: z.number().int().positive(),
  totalRecords: z.number().int().nonnegative(),
  records: z.array(z.object({
    id: z.number().int(),
    movieId: z.number().int().nullish(),
    status: z.string().nullish(),
  })),
});

async function downloadingMovies() {
  const downloading = new Set<number>();
  const entries = new Set<number>();
  let total: number | undefined;
  let page = 1;
  do {
    const data = queueSchema.parse(await arrJson("RADARR",
      `queue?page=${page}&pageSize=100&sortKey=added&sortDirection=ascending&includeUnknownMovieItems=false&includeMovie=false`));
    total ??= data.totalRecords;
    if (data.page !== page || data.totalRecords !== total || entries.size + data.records.length > total ||
      (!data.records.length && entries.size < total)) {
      throw new HttpError(502, "RADARR_QUEUE_INCOMPLETE", "La file Radarr a changé pendant sa lecture.");
    }
    for (const record of data.records) {
      if (entries.has(record.id)) throw new HttpError(502, "RADARR_QUEUE_INCOMPLETE", "La file Radarr contient une page en double.");
      entries.add(record.id);
      if (record.movieId && record.status === "downloading") downloading.add(record.movieId);
    }
    page++;
  } while (entries.size < total);
  return downloading;
}

export async function syncRadarrMovies(taskId: string) {
  const [movies, downloading] = await Promise.all([
    arrJson("RADARR", "movie").then((response) => moviesSchema.parse(response)),
    downloadingMovies(),
  ]).catch((error: unknown) => {
    if (error instanceof z.ZodError) throw new HttpError(502, "RADARR_INVALID_RESPONSE", "Radarr a renvoyé un inventaire invalide.");
    throw error;
  });
  const byTmdb = new Map<number, (typeof movies)[number]>();
  for (const movie of movies) {
    if (!movie.tmdbId) continue;
    const known = byTmdb.get(movie.tmdbId);
    if (!known || (!known.hasFile && (movie.hasFile || downloading.has(movie.id)))) byTmdb.set(movie.tmdbId, movie);
  }

  return db.$transaction(async (tx) => {
    const now = new Date();
    const task = await tx.workflowTask.updateMany({
      where: { id: taskId, kind: "AION_RADARR", status: "RUNNING" }, data: { lockedAt: now },
    });
    if (!task.count) throw new Error("Bail Radarr expiré");

    const prior = new Map((await tx.radarrMovieObservation.findMany({ where: { status: "IMPORTED" } }))
      .map((movie) => [movie.tmdbId, movie]));
    const observations = [...byTmdb.values()].flatMap((movie) => {
      if (!movie.hasFile && !downloading.has(movie.id)) return [];
      const current = prior.get(movie.tmdbId);
      const fileId = movie.movieFile?.id ?? (movie.movieFileId || null);
      const sourceDate = Date.parse(movie.movieFile?.dateAdded ?? "");
      const importedAt = movie.hasFile ? (
        Number.isFinite(sourceDate) && sourceDate <= now.getTime() ? new Date(sourceDate) :
          current?.fileId === fileId ? current.importedAt ?? now : now
      ) : null;
      return [{ tmdbId: movie.tmdbId, status: movie.hasFile ? "IMPORTED" as const : "DOWNLOADING" as const, fileId, importedAt }];
    });
    await tx.radarrMovieObservation.deleteMany();
    for (let offset = 0; offset < observations.length; offset += 1000) {
      await tx.radarrMovieObservation.createMany({ data: observations.slice(offset, offset + 1000) });
    }
    const imported = observations.filter((movie) => movie.status === "IMPORTED").length;
    const result = {
      titles: byTmdb.size, imported, downloading: observations.length - imported, missing: byTmdb.size - observations.length,
    };
    await tx.workflowTask.update({ where: { id: taskId }, data: { status: "DONE", payload: { ...result, dryRun: false } } });
    return result;
  }, { timeout: 30_000 });
}
