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
      <h1>Hello, {session.user.name ?? session.user.email ?? session.user.id}</h1>
      <p>
        This page is rendered on the server and only accessible if a valid session exists. Use the
        shared <code>getAuthSession</code> helper in any server component, route handler, or action
        to guard access.
      </p>
      <p>
        The example below calls a protected API route that echoes the active session to demonstrate
        how you can secure JSON endpoints for client-side data fetching.
      </p>
      <p>
        <Link href="/api/examples/protected" target="_blank">
          Open protected API route
        </Link>
      </p>
    </main>
  );
}
