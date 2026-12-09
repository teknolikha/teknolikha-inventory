# Teknolikha Business Center

An internal invoicing app for Teknolikha. It supports Philippine business details, customer and item management, quotations, invoices, expenses, sales/receipt/expense summaries, and polished PDF or print-ready invoice views.

## Stack

- Next.js and React
- Vercel Functions for the application API
- Neon Postgres with Drizzle ORM
- Auth.js credentials authentication and role-based access

## Local setup

1. Install Node.js 22.13 or later.
2. Install dependencies with `npm install`.
3. Copy `.env.example` to `.env.local` and supply the required values.
4. Run `npm run dev` and open `http://localhost:3000`.

Use the non-pooled Neon connection string for `DATABASE_URL_UNPOOLED` when generating or applying migrations:

```sh
npm run db:generate
npm run db:migrate
```

Run the production check with:

```sh
npm run build
```

## Deployment

The production application is hosted on Vercel and uses a Neon Postgres database. Vercel environment variables must include `DATABASE_URL`, `DATABASE_URL_UNPOOLED`, `AUTH_SECRET`, and `SETUP_TOKEN`.

`/setup` creates the first administrator only when no user account exists. Treat the setup token, auth secret, database connection strings, and `.env.local` as private; none belong in this repository.

