import "./globals.css";
import { ReactNode } from "react";
import { AuthSessionProvider } from "@/components/providers/session-provider";
import { getAuthSession } from "@/lib/auth";

export const metadata = {
  title: "WritersBlock",
  description: "Full stack starter with Next.js, Prisma and NextAuth"
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const session = await getAuthSession();

  return (
    <html lang="en">
      <body>
        <AuthSessionProvider session={session}>{children}</AuthSessionProvider>
      </body>
    </html>
  );
}
