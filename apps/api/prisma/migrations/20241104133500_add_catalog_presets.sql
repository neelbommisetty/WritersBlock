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

-- Indexes to help alphabetical sorting lookups
CREATE INDEX "genre_preset_name_idx" ON "GenrePreset"("name");
CREATE INDEX "plot_point_preset_plot_point_idx" ON "PlotPointPreset"("plotPoint");
CREATE INDEX "world_setting_preset_name_idx" ON "WorldSettingPreset"("name");
