import "./globals.css";
import { ReactNode } from "react";
import { AuthSessionProvider } from "@/components/providers/session-provider";
import { getAuthSession } from "@/lib/auth";
import { Metadata } from "next";

export const metadata: Metadata = {
  title: {
    default: "WritersBlock",
    template: "%s • WritersBlock"
  },
  description: "Full stack Next.js starter kit with Prisma and NextAuth"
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
