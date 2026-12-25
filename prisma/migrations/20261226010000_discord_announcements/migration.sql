-- CreateTable
CREATE TABLE "DiscordAnnouncement" (
    "key" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "retryAt" TIMESTAMP(3),

    CONSTRAINT "DiscordAnnouncement_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE INDEX "DiscordAnnouncement_status_createdAt_idx" ON "DiscordAnnouncement"("status", "createdAt");

