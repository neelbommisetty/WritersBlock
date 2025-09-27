"use client";

import Link from "next/link";
import { signIn } from "next-auth/react";
import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";

export default function SignInPage() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setLoading(true);

    const form = new FormData(event.currentTarget);
    const email = form.get("email")?.toString().toLowerCase() ?? "";
    const password = form.get("password")?.toString() ?? "";

    const result = await signIn("credentials", {
      email,
      password,
      redirect: false
    }).catch((error) => {
      console.error("Failed to sign in", error);
      return { error: "Unexpected error" };
    });

    setLoading(false);

    if (result?.error) {
      const message =
        result.error === "Unexpected error"
          ? "Unable to sign in right now. Please try again."
          : "Invalid email or password";
      setError(message);
      return;
    }

    router.replace("/dashboard");
  }

  return (
    <main>
      <nav>
        <strong>Sign in</strong>
        <Link href="/">Back home</Link>
      </nav>
      <form onSubmit={onSubmit}>
        <label>
          <span>Email</span>
          <input name="email" type="email" placeholder="you@example.com" required autoFocus />
        </label>
        <label>
          <span>Password</span>
          <input name="password" type="password" placeholder="••••••••" required />
        </label>
        <button type="submit" disabled={loading}>
          {loading ? "Signing in..." : "Sign in"}
        </button>
        {error ? <small style={{ color: "#fca5a5" }}>{error}</small> : null}
      </form>
      <p>
        No account yet? <Link href="/signup">Create one</Link>.
      </p>
    </main>
  );
}
