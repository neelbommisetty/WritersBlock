"use client";

import { signOut } from "next-auth/react";

export function SignOutButton() {
  return (
    <button
      type="button"
      onClick={() => signOut({ callbackUrl: "/" })}
      style={{
        background: "#f87171",
        color: "#0f172a",
        border: "1px solid rgba(15, 23, 42, 0.1)",
        fontWeight: 600
      }}
    >
      Sign out
    </button>
  );
}
