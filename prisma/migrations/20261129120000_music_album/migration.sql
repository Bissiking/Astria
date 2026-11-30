-- Ajout du type de média « album » (musique) et de l'intégration Lidarr.
-- Réutilise le pipeline existant des demandes (Request) : un album est stocké
-- dans Request avec mediaType = ALBUM, l'identifiant de catalogue (Deezer) dans
-- tmdbId et la pochette (URL) dans posterPath.

ALTER TYPE "MediaType" ADD VALUE IF NOT EXISTS 'ALBUM';
ALTER TYPE "IntegrationKind" ADD VALUE IF NOT EXISTS 'LIDARR';