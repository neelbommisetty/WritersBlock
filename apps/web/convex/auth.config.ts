import type { AuthConfig } from "convex/server";

const issuerDomain = process.env.CLERK_JWT_ISSUER_DOMAIN;
const applicationID = process.env.CLERK_CONVEX_JWT_AUDIENCE ?? "convex";

if (!issuerDomain) {
  throw new Error(
    "Missing CLERK_JWT_ISSUER_DOMAIN. Set it to your Clerk issuer domain so Convex can validate Clerk tokens."
  );
}

const authConfig: AuthConfig = {
  providers: [
    {
      domain: issuerDomain,
      applicationID,
    },
  ],
};

export default authConfig;
