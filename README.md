# WritersBlock Full-Stack Starter

A batteries-included Next.js 14 starter wired with Prisma, NextAuth, and TypeScript. It gives you a
running authentication flow, a protected dashboard, and an example API route so you can start
building features immediately.

## Tech stack

- **Next.js 14** with the App Router and React Server Components
- **TypeScript** configured with strict settings and path aliases
- **Prisma ORM** targeting PostgreSQL with a ready-to-run schema
- **NextAuth** (Credentials provider) for authentication and persisted sessions
- **Zod** validation for API routes and credential handling
- **ESLint** with the `next/core-web-vitals` preset

## Getting started

1. Install dependencies:

   ```bash
   npm install
   ```

2. Copy the environment template and fill in the values:

   ```bash
   cp .env.example .env
   ```

   | Variable | Description |
   | --- | --- |
   | `DATABASE_URL` | PostgreSQL connection string. Prisma also supports other providers if you adjust `schema.prisma`. |
   | `NEXTAUTH_SECRET` | Random string used to sign/encrypt NextAuth cookies. Generate with `openssl rand -base64 32`. |
   | `NEXTAUTH_URL` | The canonical URL for the app (e.g. `http://localhost:3000` in development). |

3. Run the initial Prisma migration and generate the client:

   ```bash
   npx prisma migrate dev
   ```

4. Start the dev server:

   ```bash
   npm run dev
   ```

Visit `http://localhost:3000` to view the marketing page, register a user, and access the dashboard.

## Project structure

```
├── prisma/
│   └── schema.prisma          # Database models for users, accounts, sessions, verification tokens
├── src/app/
│   ├── (auth)/                # Sign-in and sign-up routes rendered as client components
│   ├── api/                   # Next.js App Router API endpoints (NextAuth + example protected route)
│   ├── dashboard/             # Protected dashboard page
│   ├── globals.css            # Global styles and design tokens
│   ├── layout.tsx             # Root layout that injects the session provider
│   └── page.tsx               # Public landing page
├── src/components/            # Reusable UI pieces (e.g. sign-out button, providers)
├── src/lib/                   # Prisma client and NextAuth configuration helpers
└── src/types/                 # Type augmentations for NextAuth
```

## Authentication flows

- **Registration** – `POST /api/auth/register` stores a user with a hashed password. Duplicate
  emails respond with a 409 conflict.
- **Sign-in** – Credentials provider authenticates via Prisma and bootstraps a session.
- **Protected dashboard** – Server component that checks `getAuthSession` and redirects to `/signin`
  if the user is not authenticated.
- **Protected API route** – `GET /api/examples/protected` returns the active session or a 401 error.

The shared `getAuthSession` helper centralizes session access for both server components and API
routes.

## Useful scripts

| Script | Description |
| --- | --- |
| `npm run dev` | Start the Next.js development server. |
| `npm run build` | Create an optimized production build. |
| `npm start` | Serve the production build. |
| `npm run lint` | Run ESLint with the Next.js config. |
| `npm run prisma:generate` | Generate the Prisma client. |
| `npm run prisma:migrate` | Create or apply database migrations interactively. |
| `npm run prisma:studio` | Launch the Prisma Studio UI. |

## Extending the stack

- Add new Prisma models in `prisma/schema.prisma`, run `npm run prisma:migrate`, and consume the
  generated types from `@prisma/client`.
- Create new authenticated routes by importing `getAuthSession` in server components or API routes
  to gate access.
- Customize the UI in `src/app/globals.css` or break components into the `src/components` directory.

Happy building! 🚀
