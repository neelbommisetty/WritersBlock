"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";

export default function SignUpPage() {
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage(null);
    setError(null);
    setLoading(true);

    const form = new FormData(event.currentTarget);
    const payload = {
      name: form.get("name")?.toString() ?? "",
      email: form.get("email")?.toString().toLowerCase() ?? "",
      password: form.get("password")?.toString() ?? ""
    };

    try {
      const response = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });

      setLoading(false);

      if (!response.ok) {
        let data: unknown;
        try {
          data = await response.json();
        } catch (error) {
          console.error("Failed to parse error response", error);
        }

        const message =
          typeof data === "object" && data && "error" in data ? (data as any).error : null;
        setError(message ?? "Unable to create account");
        return;
      }

      setMessage("Account created! You can sign in now.");
      (event.currentTarget as HTMLFormElement).reset();
    } catch (error) {
      console.error("Failed to register", error);
      setLoading(false);
      setError("Unable to create account");
    }
  }

  return (
    <main>
      <nav>
        <strong>Create an account</strong>
        <Link href="/">Back home</Link>
      </nav>
      <form onSubmit={onSubmit}>
        <label>
          <span>Name</span>
          <input name="name" type="text" placeholder="Your name" required />
        </label>
        <label>
          <span>Email</span>
          <input name="email" type="email" placeholder="you@example.com" required />
        </label>
        <label>
          <span>Password</span>
          <input name="password" type="password" placeholder="At least 6 characters" required />
        </label>
        <button type="submit" disabled={loading}>
          {loading ? "Creating account..." : "Sign up"}
        </button>
        {message ? <small style={{ color: "#86efac" }}>{message}</small> : null}
        {error ? <small style={{ color: "#fca5a5" }}>{error}</small> : null}
      </form>
      <p>
        Already registered? <Link href="/signin">Sign in</Link>.
      </p>
    </main>
  );
}
