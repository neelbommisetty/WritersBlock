/* eslint-disable */
// Thin wrappers around Convex server helpers used for local type-checking.

export { queryGeneric as query, mutationGeneric as mutation, internalQueryGeneric as internalQuery, internalMutationGeneric as internalMutation, actionGeneric as action, internalActionGeneric as internalAction, httpActionGeneric as httpAction } from 'convex/server';

export type QueryCtx = any;
export type MutationCtx = any;
export type ActionCtx = any;
export type DatabaseReader = any;
export type DatabaseWriter = any;
