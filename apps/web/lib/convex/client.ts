"use client";

import { ConvexReactClient } from "convex/react";

const convexUrl = process.env.NEXT_PUBLIC_CONVEX_URL;

if (!convexUrl) {
  throw new Error(
    "Missing NEXT_PUBLIC_CONVEX_URL. Populate it in your environment before accessing Convex."
  );
}

export const convexClient: ConvexReactClient = new ConvexReactClient(convexUrl);

export const getConvexClient = (): ConvexReactClient => convexClient;
