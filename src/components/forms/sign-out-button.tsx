"use client";

import { signOut } from "next-auth/react";

export function SignOutButton() {
  return (
    <button
      type="button"
      onClick={() => signOut({ callbackUrl: "/" })}
      style={{ background: "#f87171", color: "#0f172a" }}
    >
      Sign out
    </button>
  );
}
