import type { MutationCtx, QueryCtx } from "./_generated/server";
import type { UserIdentity } from "convex/server";
import { ConvexError } from "convex/values";

type ResolvedIdentity = NonNullable<Awaited<ReturnType<QueryCtx["auth"]["getUserIdentity"]>>>;

export const requireUserIdentity = async (ctx: QueryCtx | MutationCtx): Promise<ResolvedIdentity> => {
  const identity = await ctx.auth.getUserIdentity();

  if (!identity) {
    throw new ConvexError("Authentication required.");
  }

  return identity;
};

export const resolveUserId = (identity: UserIdentity | ResolvedIdentity): string => {
  if (!identity.subject) {
    throw new ConvexError("Authenticated identity is missing a subject claim.");
  }

  return identity.subject;
};
