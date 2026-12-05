-- Les anciens passages en attente n'ont pas été demandés par Aion.
UPDATE "WorkflowTask"
SET "status" = 'CANCELLED', "lastError" = 'AION_LOCAL_QUEUE_RETIRED', "updatedAt" = CURRENT_TIMESTAMP
WHERE "kind" IN ('AION_JELLYFIN', 'AION_RADARR', 'AION_CLEANUP')
  AND "status" = 'PENDING' AND "requestId" IS NULL;
