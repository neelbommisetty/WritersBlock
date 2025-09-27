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
      email: form.get("email")?.toString() ?? "",
      password: form.get("password")?.toString() ?? ""
    };

    const response = await fetch("/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });

    setLoading(false);

    if (!response.ok) {
      const data = await response.json();
      setError(data.error ?? "Unable to create account");
      return;
    }

    setMessage("Account created! You can sign in now.");
    (event.currentTarget as HTMLFormElement).reset();
  }

  return (
    <main>
      <h1>Create an account</h1>
      <form onSubmit={onSubmit}>
        <input name="name" type="text" placeholder="Your name" required />
        <input name="email" type="email" placeholder="you@example.com" required />
        <input name="password" type="password" placeholder="At least 6 characters" required />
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
