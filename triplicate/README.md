# Triplicate

**Tell Claude about the job. Get back a quote your client can sign.**

Triplicate is a quoting app for freelancers, small agencies and trades. The customer describes a job to their own Claude. Claude writes the scope and prices from the customer's rate card and sends them to Triplicate over MCP. The customer checks and edits the quote, then shares a link. Their client picks options, asks questions and signs in the browser.

There is no AI inside Triplicate. Claude does the thinking on the customer's own plan. Triplicate stores, calculates, publishes and records.

The name comes from quote books with three carbon copies, and the app uses the same colours: **white** is your draft, **yellow** is your client's copy, **pink** is signed.

## The problem

Small service businesses lose work because quotes go out late, as a Word file or a chat message. Nobody knows whether the client opened it, and "yes" arrives as a thumbs-up with no record of what was agreed.

Claude can write a good quote, but a chat cannot give the client a live page, recalculate when they tick an option, show that they opened it, or keep a locked, signed copy.

## What it does

- **Quotes** with price lines, optional lines the client can tick, discount, tax, deposit, terms and an expiry date
- **Client page** that needs no login: choose options, see the total change, ask a question, sign or decline
- **Signed copy** with name, time and a SHA-256 fingerprint of the exact text, prices and options accepted. It is locked for everyone, Claude included
- **Rate card** that Claude reads before pricing, so it uses the customer's prices
- **Overview** with value by stage, win rate, typical time to sign, signed value by month and a list of what needs attention
- **Search, status filters, duplicate, withdraw, delete**, and a history of who changed what: you, Claude or the client
- **Clash protection:** if Claude edits a quote you have open, you are asked which version to keep. If a quote changes while the client is reading it, they must review the new version before signing

## Connect it to Claude

- **Live app:** https://triplicate-tau.vercel.app
- **MCP address:** https://triplicate-tau.vercel.app/mcp

**Claude on the web or desktop**

1. Open [your connectors](https://claude.ai/customize/connectors).
2. Choose **Add**, then **Add custom connector**.
3. Paste `https://triplicate-tau.vercel.app/mcp` and choose **Continue**. Leave the sign-in settings as they are, then choose **Add**.
4. Choose **Connect**. Log in to Triplicate (or create an account) and choose **Allow**.

The Free Claude plan allows one custom connector. On Team and Enterprise plans an Owner has to add it.

**Claude Code**

```bash
claude mcp add --transport http triplicate https://triplicate-tau.vercel.app/mcp
```

Then type `/mcp`, pick `triplicate` and sign in.

### Prompts to try

1. `Save my usual prices in Triplicate: page design 12,000 per page, copywriting 3,500 per page, booking set-up 18,000 fixed.`
2. `Quote Leena Varghese at Meridian Dental for a five-page website with online booking. Offer copywriting as an option.`
3. `Add a 5% discount to that quote and publish it.`
4. `Which quotes are waiting on clients, and has anyone asked a question?`
5. `How much have I signed this month, and what is my win rate?`

You can also give Claude a photo of a site or a pasted email and ask it to quote from that.

## MCP tools

| Tool | What it does |
| --- | --- |
| `get_business` | Business defaults and rate card. Claude calls this first |
| `create_quote` | Saves a draft and returns the calculated totals and an edit link |
| `list_quotes` | Lists quotes by status or search text |
| `get_quote` | One quote in full, with client messages and signature |
| `update_quote` | Changes any field or the price lines |
| `publish_quote` | Turns the client link on |
| `withdraw_quote` | Turns the client link off |
| `duplicate_quote` | Copies a quote into a new draft |
| `delete_quote` | Deletes an unsigned quote |
| `reply_to_client` | Answers a client question on the quote page |
| `save_rate` | Adds or changes a rate card service |
| `get_pipeline` | Totals, win rate and signed value by month |

Claude never does the arithmetic. It sends quantities and unit prices, and the app returns the totals.

## How it is built

```
Claude (customer's own plan)              Browser: owner             Browser: client
        | MCP over HTTPS, OAuth token         | session cookie           | private link
        v                                     v                          v
  /mcp  server/mcp/tools.ts          /api  server/routes        /api/public/quotes
        \______________________________|__________________________/
                                       v
                      server/services   business rules
                                       v
                       server/models    SQL
                                       v
                                   Postgres
```

- **Backend:** Node 22, TypeScript, Express 5, Zod
- **MCP:** official TypeScript SDK v2, Streamable HTTP, stateless, so any server instance can answer any call
- **Sign-in for Claude:** OAuth 2.1 with PKCE, dynamic client registration and rotating refresh tokens. Only token hashes are stored
- **Frontend:** React 19, Vite, React Router, TanStack Query, plain CSS
- **Database:** Postgres. On your own computer the app falls back to an embedded Postgres, so there is nothing to install

The web app, the REST API and the MCP tools share one set of validation rules (`shared/schemas.ts`) and one calculator (`shared/money.ts`).

## Run it on your computer

Needs Node 22 or newer.

```bash
npm install
npm run dev
```

Open http://localhost:5173. Data is kept in `.data/`. To run the production build instead, use `npm run build` and `npm start`, then open http://localhost:3000.

claude.ai cannot reach `localhost`. Claude Code can. Use the port you opened, 5173 for `npm run dev` or 3000 for `npm start`:

```bash
claude mcp add --transport http triplicate http://localhost:5173/mcp
```

### Environment variables

| Name | Needed | Meaning |
| --- | --- | --- |
| `DATABASE_URL` | When hosted | Postgres connection string |
| `PUBLIC_URL` | Only for a custom domain or another host | Public address without a trailing slash. Vercel and Render supply it themselves |
| `PORT` | No | Server port, default 3000 |

There are no AI keys, because there is no AI to call. `npm run check:no-ai` scans the code and every dependency to confirm it.

## Put it online

### Vercel and Neon (recommended, both have free plans)

1. Create a free project at [neon.com](https://neon.com) and copy the **pooled** connection string.
2. In this folder:

```bash
npx vercel login
npx vercel link
npx vercel env add DATABASE_URL production
npx vercel --prod
```

3. Open `https://YOUR-APP.vercel.app/api/health`. It should show `{"ok":true}`. Tables are created on the first request.

Give people the production address, not the longer per-deployment address, which Vercel protects with a login. If you add a custom domain later, set `PUBLIC_URL` to it and connect Claude again. Vercel's free plan is for non-commercial use, so move to a paid plan before charging customers.

### Render

Push the folder to a Git repository, choose **New > Blueprint** in Render, pick the repository and enter `DATABASE_URL`. Free Render services sleep when idle, so the first request after a pause is slow and Claude may time out once.

## Tests

| Command | Covers |
| --- | --- |
| `npm test` | Calculator, REST API, permissions, signing rules, OAuth and every step from MCP call to signature |
| `npm run build && npm run test:browser` | The whole demo in Chrome, including a phone-sized client |
| `npm run test:claude` | Real Claude Code creating a quote from one sentence. Uses a little of your Claude plan |
| `npm run check:no-ai` | No AI packages, API hosts or keys |

Set `TEST_DATABASE_URL` to run the first two against a real Postgres server.

## Limits of this version

- Triplicate does not send email. The owner shares the link, and signatures show up in the app.
- Signing records a typed name, consent, time, IP address and document fingerprint. It is not a certificate-based signature such as Aadhaar eSign.
- There is no password reset, team accounts or billing yet.

More: [business plan](docs/BUSINESS.md)
