import { mutation } from "./_generated/server";
import { v } from "convex/values";

import type { PromptRequestState, PromptResultSource, PromptResultView } from "@/lib/convex/types";

import type { MutationCtx } from "./_generated/server";
import { requireUserIdentity, resolveUserId } from "./utils";

const now = () => Date.now();

type RecordPromptArgs = {
  readonly source: PromptResultSource;
  readonly request: PromptRequestState;
  readonly response: PromptResultView["response"];
};

export const recordPromptResult: any = mutation({
  args: {
    source: v.union(v.literal("random"), v.literal("custom"), v.literal("regenerate")),
    request: v.object({
      genreId: v.string(),
      plotPointId: v.string(),
      worldSettingId: v.string(),
    }),
    response: v.object({
      prompt: v.object({
        title: v.string(),
        prompt: v.string(),
        hint: v.union(v.string(), v.null()),
      }),
      genre: v.object({
        id: v.string(),
        name: v.string(),
        description: v.union(v.string(), v.null()),
      }),
      plotPoint: v.object({
        id: v.string(),
        plotPoint: v.string(),
        premise: v.union(v.string(), v.null()),
        conflict: v.string(),
        novelty: v.string(),
      }),
      worldSetting: v.object({
        id: v.string(),
        name: v.union(v.string(), v.null()),
        description: v.union(v.string(), v.null()),
        scale: v.string(),
        worldTime: v.string(),
        worldType: v.string(),
        novelty: v.string(),
      }),
    }),
  },
  handler: async (ctx: MutationCtx, args: RecordPromptArgs) => {
    const identity = await requireUserIdentity(ctx);
    const userId = resolveUserId(identity);
    const timestamp = now();

    const historyId = await ctx.db.insert("promptHistory", {
      userId,
      requestGenreId: args.request.genreId,
      requestPlotPointId: args.request.plotPointId,
      requestWorldSettingId: args.request.worldSettingId,
      responsePrompt: args.response.prompt,
      responseGenre: args.response.genre,
      responsePlotPoint: args.response.plotPoint,
      responseWorldSetting: args.response.worldSetting,
      source: args.source,
    });

    const existingState = await ctx.db
      .query("promptStates")
      .withIndex("by_user", (q: any) => q.eq("userId", userId))
      .first();

    if (existingState) {
      await ctx.db.patch(existingState._id, {
        lastRequestGenreId: args.request.genreId,
        lastRequestPlotPointId: args.request.plotPointId,
        lastRequestWorldSettingId: args.request.worldSettingId,
        lastResultId: historyId,
        updatedAt: timestamp,
      });
    } else {
      await ctx.db.insert("promptStates", {
        userId,
        selectedGenreId: null,
        selectedPlotPointId: null,
        selectedWorldSettingId: null,
        lastRequestGenreId: args.request.genreId,
        lastRequestPlotPointId: args.request.plotPointId,
        lastRequestWorldSettingId: args.request.worldSettingId,
        lastResultId: historyId,
        updatedAt: timestamp,
      });
    }

    return { historyId };
  },
});
