# Teknolikha Invoice Center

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

## Facebook Page Inbox

Administrators open **Inbox**, select a Messenger contact, type a text reply and press **Send reply**. The conversation records who replied. Conversations start with incoming messages received after the Page subscription. This version shows attachment types, the latest 100 messages per conversation and text replies sent from this app. The Inbox uses Messenger profile names when available and identifies other conversations by the last six digits of their Page-scoped ID. On localhost, set META_PAGE_ID to read the shared Inbox. Set META_GRAPH_VERSION and META_PAGE_ACCESS_TOKEN to look up names and reply. Keep the webhook pointed at production.

### Connect the TEKNOLIKHA Page

1. In [Meta for Developers](https://developers.facebook.com/apps/), configure Messenger for your business app. A person with the required Page access must authorize the TEKNOLIKHA Page and generate a Page access token with the Messenger permissions required by Meta, including `pages_messaging`.
2. Set these server-side environment variables in the target environment and restart or redeploy the app.

   | Variable | Value |
   | --- | --- |
   | META_PAGE_ID | Numeric Facebook Page ID |
   | META_PAGE_ACCESS_TOKEN | Page token from Meta |
   | META_APP_SECRET | Secret for the same Meta app |
   | META_WEBHOOK_VERIFY_TOKEN | A long random secret you choose for callback verification |
   | META_GRAPH_VERSION | A supported Graph API version for your Meta app, in vNN.0 format |

3. In Messenger webhook settings enter the public HTTPS URL ending in `/api/messenger/webhook` and the matching verification token. Subscribe the app to the Page and its **messages** event. Meta needs a publicly reachable callback even when testing locally.
4. First test with a Meta app-role account. Message the Page from Messenger, open Inbox as an administrator and send a manual reply. Confirm receipt in Messenger and the administrator’s name in the thread. For ordinary customers, complete any required App Review, Advanced Access and business verification, then put the Meta app in live mode.
5. Standard replies are available for 24 hours after the customer's latest message. If delivery is unconfirmed, check the Page conversation before sending again.

See the [Messenger Platform setup guide](https://developers.facebook.com/docs/messenger-platform/getting-started/quick-start/) and [Send API](https://developers.facebook.com/docs/messenger-platform/send-messages/).
