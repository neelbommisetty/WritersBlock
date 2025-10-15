import { mutation, query } from "./_generated/server";
import { v } from "convex/values";

import type {
  PromptRequestState,
  PromptResultSource,
  PromptResultView,
  PromptStateSnapshot,
  SelectionState,
} from "@/lib/convex/types";

import type { MutationCtx, QueryCtx } from "./_generated/server";
import { requireUserIdentity, resolveUserId } from "./utils";

const now = () => Date.now();

export const getCurrentState: any = query(async ({ db, auth }: QueryCtx): Promise<PromptStateSnapshot | null> => {
  const identity = await auth.getUserIdentity();

  if (!identity) {
    return null;
  }

  const userId = resolveUserId(identity);

  const stateDoc = await db
    .query("promptStates")
    .withIndex("by_user", (q: any) => q.eq("userId", userId))
    .first();

  if (!stateDoc) {
    return {
      selection: {
        genreId: null,
        plotPointId: null,
        worldSettingId: null,
      },
      lastRequest: null,
      lastResult: null,
    };
  }

  const historyDoc = stateDoc.lastResultId ? await db.get(stateDoc.lastResultId) : null;

  const hasLastRequest =
    stateDoc.lastRequestGenreId !== null &&
    stateDoc.lastRequestPlotPointId !== null &&
    stateDoc.lastRequestWorldSettingId !== null;

  const lastRequest: PromptRequestState | null = hasLastRequest
    ? {
        genreId: stateDoc.lastRequestGenreId,
        plotPointId: stateDoc.lastRequestPlotPointId,
        worldSettingId: stateDoc.lastRequestWorldSettingId,
      }
    : null;

  const lastResult: PromptResultView | null = historyDoc
    ? {
        id: historyDoc._id,
        request: {
          genreId: historyDoc.requestGenreId,
          plotPointId: historyDoc.requestPlotPointId,
          worldSettingId: historyDoc.requestWorldSettingId,
        },
        response: {
          prompt: {
            title: historyDoc.responsePrompt.title,
            prompt: historyDoc.responsePrompt.prompt,
            hint: historyDoc.responsePrompt.hint,
          },
          genre: {
            id: historyDoc.responseGenre.id,
            name: historyDoc.responseGenre.name,
            description: historyDoc.responseGenre.description,
          },
          plotPoint: {
            id: historyDoc.responsePlotPoint.id,
            plotPoint: historyDoc.responsePlotPoint.plotPoint,
            premise: historyDoc.responsePlotPoint.premise,
            conflict: historyDoc.responsePlotPoint.conflict,
            novelty: historyDoc.responsePlotPoint.novelty,
          },
          worldSetting: {
            id: historyDoc.responseWorldSetting.id,
            name: historyDoc.responseWorldSetting.name,
            description: historyDoc.responseWorldSetting.description,
            scale: historyDoc.responseWorldSetting.scale,
            worldTime: historyDoc.responseWorldSetting.worldTime,
            worldType: historyDoc.responseWorldSetting.worldType,
            novelty: historyDoc.responseWorldSetting.novelty,
          },
        },
        source: historyDoc.source as PromptResultSource,
        createdAt: historyDoc._creationTime,
      }
    : null;

  return {
    selection: {
      genreId: stateDoc.selectedGenreId,
      plotPointId: stateDoc.selectedPlotPointId,
      worldSettingId: stateDoc.selectedWorldSettingId,
    },
    lastRequest,
    lastResult,
  };
});

export const saveSelection: any = mutation({
  args: {
    genreId: v.union(v.string(), v.null()),
    plotPointId: v.union(v.string(), v.null()),
    worldSettingId: v.union(v.string(), v.null()),
  },
  handler: async (ctx: MutationCtx, args: SelectionState) => {
    const identity = await requireUserIdentity(ctx);
    const userId = resolveUserId(identity);
    const timestamp = now();

    const existingState = await ctx.db
      .query("promptStates")
      .withIndex("by_user", (q: any) => q.eq("userId", userId))
      .first();

    if (existingState) {
      await ctx.db.patch(existingState._id, {
        selectedGenreId: args.genreId,
        selectedPlotPointId: args.plotPointId,
        selectedWorldSettingId: args.worldSettingId,
        updatedAt: timestamp,
      });
      return { stateId: existingState._id };
    }

    const stateId = await ctx.db.insert("promptStates", {
      userId,
      selectedGenreId: args.genreId,
      selectedPlotPointId: args.plotPointId,
      selectedWorldSettingId: args.worldSettingId,
      lastRequestGenreId: null,
      lastRequestPlotPointId: null,
      lastRequestWorldSettingId: null,
      updatedAt: timestamp,
    });

    return { stateId };
  },
});
