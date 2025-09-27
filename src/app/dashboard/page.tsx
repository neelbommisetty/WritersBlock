import { redirect } from "next/navigation";
import Link from "next/link";
import { getAuthSession } from "@/lib/auth";
import { SignOutButton } from "@/components/forms/sign-out-button";

export default async function DashboardPage() {
  const session = await getAuthSession();

  if (!session?.user) {
    redirect("/signin");
  }

  return (
    <main>
      <nav>
        <strong>Dashboard</strong>
        <SignOutButton />
      </nav>
      <h1>Hello, {session.user.name ?? session.user.email}</h1>
      <p>
        This page is rendered on the server and only accessible if a valid session exists. You can
        use the same session helper to protect API routes or other server components.
      </p>
      <p>
        Try calling the example API route to see your current session reflected in JSON format.
      </p>
      <p>
        <Link href="/api/examples/protected" target="_blank">
          Open protected API route
        </Link>
      </p>
    </main>
  );
}
