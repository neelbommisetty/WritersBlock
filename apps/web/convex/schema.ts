import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

const schema = defineSchema({
  users: defineTable({
    clerkId: v.string(),
    displayName: v.optional(v.string()),
    imageUrl: v.optional(v.string()),
    createdAt: v.number(),
  }).index("by_clerk_id", ["clerkId"]),
  promptHistory: defineTable({
    userId: v.id("users"),
    prompt: v.string(),
    title: v.optional(v.string()),
    genreId: v.string(),
    plotPointId: v.string(),
    worldSettingId: v.string(),
    status: v.union(
      v.literal("backlog"),
      v.literal("inProgress"),
      v.literal("completed"),
    ),
    isFavorite: v.boolean(),
    notes: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
    lastInteractedAt: v.optional(v.number()),
  })
    .index("by_user", ["userId"])
    .index("by_user_status", ["userId", "status"])
    .index("by_user_favorite", ["userId", "isFavorite"])
    .index("by_user_genre", ["userId", "genreId"])
    .index("by_user_plot_point", ["userId", "plotPointId"])
    .index("by_user_world_setting", ["userId", "worldSettingId"])
    .index("by_user_created_at", ["userId", "createdAt"]),
  promptComponents: defineTable({
    historyId: v.id("promptHistory"),
    genre: v.object({
      id: v.string(),
      name: v.string(),
      description: v.optional(v.string()),
    }),
    plotPoint: v.object({
      id: v.string(),
      name: v.string(),
      description: v.optional(v.string()),
    }),
    worldSetting: v.object({
      id: v.string(),
      name: v.string(),
      description: v.optional(v.string()),
    }),
    createdAt: v.number(),
  }).index("by_history", ["historyId"]),
});

export default schema;
