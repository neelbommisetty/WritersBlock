import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

const schema = defineSchema({
  promptStates: defineTable({
    userId: v.string(),
    selectedGenreId: v.union(v.string(), v.null()),
    selectedPlotPointId: v.union(v.string(), v.null()),
    selectedWorldSettingId: v.union(v.string(), v.null()),
    lastRequestGenreId: v.union(v.string(), v.null()),
    lastRequestPlotPointId: v.union(v.string(), v.null()),
    lastRequestWorldSettingId: v.union(v.string(), v.null()),
    lastResultId: v.optional(v.id("promptHistory")),
    updatedAt: v.number(),
  })
    .index("by_user", ["userId"])
    .index("by_user_updated", ["userId", "updatedAt"]),
  promptHistory: defineTable({
    userId: v.string(),
    requestGenreId: v.string(),
    requestPlotPointId: v.string(),
    requestWorldSettingId: v.string(),
    responsePrompt: v.object({
      title: v.string(),
      prompt: v.string(),
      hint: v.union(v.string(), v.null()),
    }),
    responseGenre: v.object({
      id: v.string(),
      name: v.string(),
      description: v.union(v.string(), v.null()),
    }),
    responsePlotPoint: v.object({
      id: v.string(),
      plotPoint: v.string(),
      premise: v.union(v.string(), v.null()),
      conflict: v.string(),
      novelty: v.string(),
    }),
    responseWorldSetting: v.object({
      id: v.string(),
      name: v.union(v.string(), v.null()),
      description: v.union(v.string(), v.null()),
      scale: v.string(),
      worldTime: v.string(),
      worldType: v.string(),
      novelty: v.string(),
    }),
    source: v.string(),
  })
    .index("by_user", ["userId"])
    .index("by_user_creation", ["userId", "_creationTime"]),
});

export default schema;
