-- CreateEnum
CREATE TYPE "PromptStatus" AS ENUM ('BACKLOG', 'IN_PROGRESS', 'COMPLETED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "PromptCatalog" AS ENUM ('GENRE', 'PLOT_POINT', 'WORLD_SETTING');

-- CreateTable
CREATE TABLE "PromptHistory" (
    "id" TEXT NOT NULL,
    "clerkUserId" TEXT NOT NULL,
    "status" "PromptStatus" NOT NULL DEFAULT 'BACKLOG',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "includeHint" BOOLEAN NOT NULL DEFAULT false,
    "isFavorite" BOOLEAN NOT NULL DEFAULT false,
    "genreId" TEXT NOT NULL,
    "plotPointId" TEXT NOT NULL,
    "worldSettingId" TEXT NOT NULL,
    "promptTitle" TEXT,
    "promptBody" TEXT,
    "promptHint" TEXT,

    CONSTRAINT "PromptHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PromptComponent" (
    "id" TEXT NOT NULL,
    "historyId" TEXT NOT NULL,
    "catalog" "PromptCatalog" NOT NULL,
    "catalogEntryId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PromptComponent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "prompt_history_clerk_user_status_idx" ON "PromptHistory"("clerkUserId", "status");

-- CreateIndex
CREATE INDEX "prompt_history_clerk_user_favourite_idx" ON "PromptHistory"("clerkUserId", "isFavorite");

-- CreateIndex
CREATE INDEX "prompt_history_genre_idx" ON "PromptHistory"("genreId");

-- CreateIndex
CREATE INDEX "prompt_history_plot_point_idx" ON "PromptHistory"("plotPointId");

-- CreateIndex
CREATE INDEX "prompt_history_world_setting_idx" ON "PromptHistory"("worldSettingId");

-- CreateIndex
CREATE INDEX "prompt_component_catalog_idx" ON "PromptComponent"("catalog", "catalogEntryId");

-- CreateIndex
CREATE UNIQUE INDEX "prompt_component_catalog_unique" ON "PromptComponent"("historyId", "catalog");

-- AddForeignKey
ALTER TABLE "PromptComponent" ADD CONSTRAINT "PromptComponent_historyId_fkey" FOREIGN KEY ("historyId") REFERENCES "PromptHistory"("id") ON DELETE CASCADE ON UPDATE CASCADE;
