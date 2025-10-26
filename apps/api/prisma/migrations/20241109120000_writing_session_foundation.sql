-- CreateEnum
CREATE TYPE "WritingSessionStatus" AS ENUM ('IN_PROGRESS', 'COMPLETED', 'ARCHIVED');

-- CreateTable
CREATE TABLE "WritingSession" (
    "id" TEXT NOT NULL,
    "clerkUserId" TEXT NOT NULL,
    "promptHistoryId" TEXT,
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
CREATE UNIQUE INDEX "WritingSession_currentEvaluationId_key" ON "WritingSession"("currentEvaluationId");

-- CreateIndex
CREATE INDEX "writing_session_user_idx" ON "WritingSession"("clerkUserId");

-- CreateIndex
CREATE INDEX "writing_session_prompt_history_idx" ON "WritingSession"("promptHistoryId");

-- CreateIndex
CREATE INDEX "writing_session_status_idx" ON "WritingSession"("status");

-- CreateIndex
CREATE INDEX "writing_session_eval_session_idx" ON "WritingSessionEvaluation"("sessionId");

-- CreateIndex
CREATE INDEX "writing_session_eval_evaluated_at_idx" ON "WritingSessionEvaluation"("evaluatedAt");

-- AddForeignKey
ALTER TABLE "WritingSession" ADD CONSTRAINT "WritingSession_promptHistoryId_fkey" FOREIGN KEY ("promptHistoryId") REFERENCES "PromptHistory"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WritingSession" ADD CONSTRAINT "WritingSession_currentEvaluationId_fkey" FOREIGN KEY ("currentEvaluationId") REFERENCES "WritingSessionEvaluation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WritingSessionEvaluation" ADD CONSTRAINT "WritingSessionEvaluation_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "WritingSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

