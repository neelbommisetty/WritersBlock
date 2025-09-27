import Link from "next/link";
import { getAuthSession } from "@/lib/auth";

export default async function HomePage() {
  const session = await getAuthSession();

  return (
    <main>
      <nav>
        <strong>WritersBlock</strong>
        {session?.user ? (
          <Link href="/dashboard">Dashboard</Link>
        ) : (
          <Link href="/signin">Sign in</Link>
        )}
      </nav>
      <h1>Full-stack TypeScript starter</h1>
      <p>
        This project ships with Next.js, Prisma, and NextAuth configured so you can start building
        authenticated applications quickly. Use the dashboard to see the authenticated area and the
        example API route to fetch protected data.
      </p>
      <p>
        Head over to the README to learn how to run migrations and configure your environment
        variables.
      </p>
    </main>
  );
}
