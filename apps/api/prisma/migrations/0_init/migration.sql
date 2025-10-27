-- CreateEnum
CREATE TYPE "StorySparkCatalog" AS ENUM ('GENRE', 'PLOT_POINT', 'WORLD_SETTING');

-- CreateEnum
CREATE TYPE "WritingSessionStatus" AS ENUM ('IN_PROGRESS', 'COMPLETED', 'ARCHIVED');

-- CreateTable
CREATE TABLE "GenrePreset" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GenrePreset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlotPointPreset" (
    "id" TEXT NOT NULL,
    "plotPoint" TEXT NOT NULL,
    "premise" TEXT NOT NULL,
    "conflict" TEXT NOT NULL,
    "novelty" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlotPointPreset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorldSettingPreset" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "worldTime" TEXT NOT NULL,
    "scale" TEXT NOT NULL,
    "worldType" TEXT NOT NULL,
    "novelty" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WorldSettingPreset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StorySparkHistory" (
    "id" TEXT NOT NULL,
    "clerkUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "includeHint" BOOLEAN NOT NULL DEFAULT true,
    "isFavorite" BOOLEAN NOT NULL DEFAULT false,
    "genreId" TEXT NOT NULL,
    "plotPointId" TEXT NOT NULL,
    "worldSettingId" TEXT NOT NULL,
    "sparkTitle" TEXT,
    "sparkBody" TEXT,
    "sparkHint" TEXT,

    CONSTRAINT "StorySparkHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StorySparkComponent" (
    "id" TEXT NOT NULL,
    "storySparkHistoryId" TEXT NOT NULL,
    "catalog" "StorySparkCatalog" NOT NULL,
    "catalogEntryId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StorySparkComponent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WritingSession" (
    "id" TEXT NOT NULL,
    "clerkUserId" TEXT NOT NULL,
    "storySparkHistoryId" TEXT,
    "status" "WritingSessionStatus" NOT NULL DEFAULT 'IN_PROGRESS',
    "includePromptAdherence" BOOLEAN NOT NULL DEFAULT true,
    "content" JSONB,
    "contentText" TEXT,
    "currentEvaluationId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WritingSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WritingSessionEvaluation" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "includePromptAdherence" BOOLEAN NOT NULL DEFAULT true,
    "promptAdherenceScore" DOUBLE PRECISION,
    "breakdown" JSONB,
    "nextSteps" JSONB,
    "metadata" JSONB,
    "errorCode" TEXT,
    "durationMs" INTEGER,
    "evaluatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WritingSessionEvaluation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "story_spark_history_clerk_user_favourite_idx" ON "StorySparkHistory"("clerkUserId", "isFavorite");

-- CreateIndex
CREATE INDEX "story_spark_history_genre_idx" ON "StorySparkHistory"("genreId");

-- CreateIndex
CREATE INDEX "story_spark_history_plot_point_idx" ON "StorySparkHistory"("plotPointId");

-- CreateIndex
CREATE INDEX "story_spark_history_world_setting_idx" ON "StorySparkHistory"("worldSettingId");

-- CreateIndex
CREATE INDEX "story_spark_component_catalog_idx" ON "StorySparkComponent"("catalog", "catalogEntryId");

-- CreateIndex
CREATE UNIQUE INDEX "story_spark_component_catalog_unique" ON "StorySparkComponent"("storySparkHistoryId", "catalog");

-- CreateIndex
CREATE UNIQUE INDEX "WritingSession_currentEvaluationId_key" ON "WritingSession"("currentEvaluationId");

-- CreateIndex
CREATE INDEX "writing_session_user_idx" ON "WritingSession"("clerkUserId");

-- CreateIndex
CREATE INDEX "writing_session_story_spark_history_idx" ON "WritingSession"("storySparkHistoryId");

-- CreateIndex
CREATE INDEX "writing_session_status_idx" ON "WritingSession"("status");

-- CreateIndex
CREATE INDEX "writing_session_eval_session_idx" ON "WritingSessionEvaluation"("sessionId");

-- CreateIndex
CREATE INDEX "writing_session_eval_evaluated_at_idx" ON "WritingSessionEvaluation"("evaluatedAt");

-- AddForeignKey
ALTER TABLE "StorySparkComponent" ADD CONSTRAINT "StorySparkComponent_storySparkHistoryId_fkey" FOREIGN KEY ("storySparkHistoryId") REFERENCES "StorySparkHistory"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WritingSession" ADD CONSTRAINT "WritingSession_storySparkHistoryId_fkey" FOREIGN KEY ("storySparkHistoryId") REFERENCES "StorySparkHistory"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WritingSession" ADD CONSTRAINT "WritingSession_currentEvaluationId_fkey" FOREIGN KEY ("currentEvaluationId") REFERENCES "WritingSessionEvaluation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WritingSessionEvaluation" ADD CONSTRAINT "WritingSessionEvaluation_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "WritingSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

