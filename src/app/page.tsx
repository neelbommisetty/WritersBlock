import Link from "next/link";
import { getAuthSession } from "@/lib/auth";

const features = [
  "Credentials-based auth with Prisma-backed sessions",
  "Protected dashboard route built with server components",
  "Example protected API route returning the current session",
  "Strict TypeScript, ESLint, and path aliases configured out of the box"
];

export default async function HomePage() {
  const session = await getAuthSession();

  return (
    <main>
      <nav>
        <strong>WritersBlock</strong>
        {session?.user ? <Link href="/dashboard">Dashboard</Link> : <Link href="/signin">Sign in</Link>}
      </nav>
      <h1>Full-stack TypeScript starter</h1>
      <p>
        Kickstart your product with a modern Next.js setup. Authentication, database access, and
        tooling are already configured so you can focus on shipping features instead of wiring up the
        basics.
      </p>
      <ul>
        {features.map((feature) => (
          <li key={feature}>{feature}</li>
        ))}
      </ul>
      <p>
        Visit the README for setup instructions and extend the Prisma schema as your data needs
        grow. The dashboard demonstrates how to guard server-rendered routes, and the protected API
        route shows how to secure JSON endpoints.
      </p>
    </main>
  );
}
