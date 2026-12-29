import type { MediaDetails, MediaSummary } from "@/modules/tmdb";

export const weights = { ratings: 25, genres: 25, history: 15, actors: 10, creators: 10, themes: 10, favorites: 5 };
type Axis = keyof typeof weights;
export type Signal = { title: MediaDetails; stars?: number; favorite: boolean; watched: boolean };
export type Suggestion = { item: MediaSummary; score: number | null; reason: string };
type Candidate = MediaSummary & Partial<MediaDetails>;
type Evidence = { sum: number; sources: Set<string>; reason: string };
const id = (item: MediaSummary) => item.mediaType + ":" + item.tmdbId;

export function creators(item: Candidate) {
  return item.crew?.filter(person => ["Director", "Creator"].includes(person.job)) ?? [];
}

function features(item: Candidate) {
  return {
    actors: item.cast?.map(person => "actor:" + person.id) ?? [],
    creators: creators(item).map(person => "creator:" + person.id),
    themes: [...(item.keywords ?? []).map(word => "word:" + word.id), ...(item.collection ? ["collection:" + item.collection.id] : [])],
    genres: item.genreIds.map(n => "genre:" + n),
  };
}

function profile(signals: Signal[]) {
  const index = new Map<string, Evidence>();
  let source = "";
  function add(axis: Axis, field: string, value: number, reason: string) {
    const k = axis + "/" + field;
    const entry = index.get(k) ?? { sum: 0, sources: new Set<string>(), reason };
    if (entry.sources.has(source)) return;
    entry.sources.add(source);
    entry.sum += value;
    if (value > 0) entry.reason = reason;
    index.set(k, entry);
  }
  for (const {title, stars, favorite, watched} of signals) {
    source = id(title);
    const value = stars ? (stars - 3) / 2 : favorite ? 1 : 0;
    if (!value) continue;
    const fields = features(title);
    for (const genre of title.genres) add("genres", "genre:" + genre.id, value, "Un genre que vous appréciez · " + genre.name);
    for (const person of title.cast) add("actors", "actor:" + person.id, value, "Avec " + person.name + ", comme dans " + title.title);
    for (const person of creators(title)) add("creators", "creator:" + person.id, value, "Par " + person.name + ", comme " + title.title);
    for (const theme of fields.themes) add("themes", theme, value, "Un univers commun avec " + title.title);
    // L'historique confirme une appréciation explicite, y compris négative.
    for (const field of [...Object.values(fields).flat(), ...title.related.map(id)]) {
      const why = "Proche de " + title.title;
      if (stars) add("ratings", field, value, why + " · votre note " + stars + "/5");
      if (favorite && value > 0) add("favorites", field, 1, why + ", dans vos favoris");
      if (watched) add("history", field, value, why + ", vu et évalué ou ajouté aux favoris");
    }
  }
  return index;
}

export function rank(signals: Signal[], candidates: Candidate[], excluded: Set<string>, limit = 12): Suggestion[] {
  const index = profile(signals);
  const skip = new Set([...excluded, ...signals.map(s => id(s.title))]);
  const pool = [...new Map(candidates.map(item => [id(item), item])).values()].filter(item => !skip.has(id(item)));
  const ranked = pool.map(item => {
    const fields = features(item);
    const all = [id(item), ...Object.values(fields).flat()];
    // Un film aimé reste un seul avis, même avec plusieurs acteurs et genres communs.
    const sources = new Set<string>();
    let sum = 0, total = 0;
    let reason = "À découvrir cette semaine", best = 0;
    for (const axis of Object.keys(weights) as Axis[]) {
      const keys = axis in fields ? fields[axis as keyof typeof fields] : all;
      const matches = keys.flatMap(field => index.get(axis + "/" + field) ?? []);
      if (!matches.length) continue;
      const strength = matches.reduce((acc, m) => acc + m.sum / m.sources.size, 0) / matches.length;
      for (const match of matches) for (const source of match.sources) sources.add(source);
      total += weights[axis];
      sum += weights[axis] * strength;
      const positive = matches.find(m => m.sum > 0);
      // Préférer un lien précis à une simple ressemblance de genre.
      const specificity = axis === "actors" || axis === "creators" || axis === "themes" ? 3 : keys[0] === id(item) && index.has(axis + "/" + id(item)) ? 2 : 1;
      if (positive && strength * specificity > best) {
        best = strength * specificity;
        reason = positive.reason;
      }
    }
    // Une correspondance isolée reste proche du neutre, même avec une seule note de 5.
    const evidence = sources.size;
    const score = total ? Math.round(50 + 50 * (sum / total) * evidence / (evidence + 1)) : null;
    return { item, score, reason, priority: (score ?? 50) + Math.min(total, 100) / 20 };
  });
  const result: Suggestion[] = [];
  while (ranked.length && result.length < limit) {
    ranked.sort((a,b) => b.priority - a.priority || b.item.popularity - a.item.popularity || id(a.item).localeCompare(id(b.item)));
    const next = ranked.shift()!;
    if (next.score !== null && next.score < 50) continue;
    result.push({ item: next.item, reason: next.reason, score: next.score });
    for (const entry of ranked) {
      if (entry.item.genreIds[0] && entry.item.genreIds[0] === next.item.genreIds[0]) entry.priority -= 12;
      if (creators(next.item).some(p => creators(entry.item).some(other => other.id === p.id))) entry.priority -= 10;
      if (next.item.cast?.slice(0,3).some(p => entry.item.cast?.slice(0,3).some(other => other.id === p.id))) entry.priority -= 6;
      if (entry.item.collection && entry.item.collection.id === next.item.collection?.id) entry.priority -= 30;
    }
  }
  return result;
}
