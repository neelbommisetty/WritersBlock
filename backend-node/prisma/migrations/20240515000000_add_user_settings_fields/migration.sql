-- Add user settings fields to align with FastAPI metadata
ALTER TABLE "User"
    ADD COLUMN IF NOT EXISTS "language" TEXT NOT NULL DEFAULT 'en',
    ADD COLUMN IF NOT EXISTS "allowNsfw" BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS "nsfwConfirmedAt" TIMESTAMP,
    ADD COLUMN IF NOT EXISTS "reputation" DOUBLE PRECISION NOT NULL DEFAULT 0;
