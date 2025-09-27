-- Alter the Story table to support the expanded data model
ALTER TABLE "Story" ADD COLUMN "legacy_id" TEXT;
UPDATE "Story" SET "legacy_id" = "id" WHERE "legacy_id" IS NULL;

ALTER TABLE "Story" DROP CONSTRAINT IF EXISTS "Story_authorId_fkey";
ALTER TABLE "Story" DROP CONSTRAINT "Story_pkey";

ALTER TABLE "Story" RENAME COLUMN "authorId" TO "author_id";
ALTER TABLE "Story" RENAME COLUMN "createdAt" TO "created_at";
ALTER TABLE "Story" RENAME COLUMN "updatedAt" TO "updated_at";

ALTER TABLE "Story" DROP COLUMN "id";

DROP SEQUENCE IF EXISTS "Story_id_seq";
CREATE SEQUENCE "Story_id_seq";
ALTER TABLE "Story" ADD COLUMN "id" INTEGER DEFAULT nextval('"Story_id_seq"');
UPDATE "Story" SET "id" = nextval('"Story_id_seq"') WHERE "id" IS NULL;
ALTER TABLE "Story" ALTER COLUMN "id" SET NOT NULL;
ALTER SEQUENCE "Story_id_seq" OWNED BY "Story"."id";
SELECT setval('"Story_id_seq"', (SELECT COALESCE(MAX("id"), 0) FROM "Story"), true);
ALTER TABLE "Story" ADD CONSTRAINT "Story_pkey" PRIMARY KEY ("id");

ALTER TABLE "Story" ADD CONSTRAINT "Story_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Story" ADD COLUMN "language" TEXT NOT NULL DEFAULT 'en';
ALTER TABLE "Story" ADD COLUMN "is_public" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Story" ADD COLUMN "is_nsfw" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Story" ADD COLUMN "nsfw_confidence" DOUBLE PRECISION NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS "Story_author_id_idx" ON "Story"("author_id");
CREATE INDEX IF NOT EXISTS "Story_is_nsfw_idx" ON "Story"("is_nsfw");

-- Create StoryRevision table
CREATE TABLE IF NOT EXISTS "story_revision" (
    "id" SERIAL PRIMARY KEY,
    "story_id" INTEGER NOT NULL,
    "content" TEXT NOT NULL,
    "created_at" TIMESTAMP NOT NULL DEFAULT NOW(),
    CONSTRAINT "story_revision_story_id_fkey" FOREIGN KEY ("story_id") REFERENCES "Story"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- Create StoryEvaluation table
CREATE TABLE IF NOT EXISTS "story_evaluation" (
    "id" SERIAL PRIMARY KEY,
    "story_id" INTEGER NOT NULL,
    "readability_score" DOUBLE PRECISION NOT NULL,
    "style_score" DOUBLE PRECISION NOT NULL,
    "grammar_score" DOUBLE PRECISION NOT NULL,
    "prompt_adherence_score" DOUBLE PRECISION NOT NULL,
    "subjective_score" DOUBLE PRECISION NOT NULL,
    "overall_score" DOUBLE PRECISION NOT NULL,
    "suggestions" TEXT NOT NULL,
    "language" TEXT NOT NULL DEFAULT 'en',
    "created_at" TIMESTAMP NOT NULL DEFAULT NOW(),
    CONSTRAINT "story_evaluation_story_id_fkey" FOREIGN KEY ("story_id") REFERENCES "Story"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- Create Review table
CREATE TABLE IF NOT EXISTS "review" (
    "id" SERIAL PRIMARY KEY,
    "story_id" INTEGER NOT NULL,
    "reviewer_id" UUID,
    "rating" DOUBLE PRECISION NOT NULL,
    "comment" TEXT NOT NULL,
    "language" TEXT NOT NULL DEFAULT 'en',
    "read_duration_seconds" INTEGER NOT NULL DEFAULT 0,
    "weight" DOUBLE PRECISION NOT NULL DEFAULT 1.0,
    "is_flagged" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP NOT NULL DEFAULT NOW(),
    CONSTRAINT "review_story_id_fkey" FOREIGN KEY ("story_id") REFERENCES "Story"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "review_reviewer_id_fkey" FOREIGN KEY ("reviewer_id") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "review_story_id_idx" ON "review"("story_id");

-- Create StoryView table
CREATE TABLE IF NOT EXISTS "story_view" (
    "id" SERIAL PRIMARY KEY,
    "story_id" INTEGER NOT NULL,
    "viewed_at" TIMESTAMP NOT NULL DEFAULT NOW(),
    CONSTRAINT "story_view_story_id_fkey" FOREIGN KEY ("story_id") REFERENCES "Story"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "story_view_story_id_idx" ON "story_view"("story_id");
CREATE INDEX IF NOT EXISTS "story_view_viewed_at_idx" ON "story_view"("viewed_at");
