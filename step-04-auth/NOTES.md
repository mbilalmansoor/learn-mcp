# Step 04: Adding Authorization with Better Auth and D1

Live server: https://learn-mcp-step-04.m-bilalmansoor999.workers.dev/mcp

## Run, test and deploy

- Install: `npm install`
- Run locally: `npm run dev` (`cf dev`). The MCP endpoint is at `http://localhost:5173/mcp`.
- Test: `npm test` (Vitest with Cloudflare's plugin; checks cross-user note isolation and admin gating).
- Typecheck: `npm run typecheck` (`cf workers types && tsc`).
- Deploy: `npx cf deploy` (needs `npx cf auth login` once, then `npx cf workers secrets update BETTER_AUTH_SECRET` — you run it in your terminal, I never see the value).
- Storage: Workers KV namespace (bound as `NOTES`, id `a43cba3bf1564e9e93eb07a495de4fa2`) and D1 auth database `learn-mcp-step-04-auth` (bound as `DB`).

## What this step adds

- **OAuth sign-in**: Better Auth acts as the OAuth authorization server (`mcp()` plugin from `@better-auth/mcp`), with Client ID Metadata Documents (`cimd()` from `@better-auth/cimd`) for Claude's discovery flow.
- **D1 auth database**: Users, sessions, OAuth clients and memberships live in `learn-mcp-step-04-auth` (only auth data — business data stays out of D1).
- **Companies and roles**: Better Auth's organization plugin puts every user in a company with role `member` or `admin`; a personal company is created on first sign-in.
- **Identity from the token only**: Every `/mcp` request is validated via `requireMcpAuth`; the user ID, company ID and role come from the verified token, never from tool arguments.
- **Per-user notes**: KV keys are `org:<orgId>:user:<userId>:note:<noteId>`, so one user can never reach another user's notes.
- **Admin-only tool**: `list_company_members` returns a clear error for members; role is re-checked on every call.

## Status and checks (26 December 2026)

- Typecheck and `npm test` pass: 12 tests covering note isolation, admin gating and the client-metadata fetcher.
- Live `/mcp` without a token returns 401 with the protected-resource challenge.
- Claude connector works end to end: sign-in, consent, creating and listing a note, and `list_company_members` for an admin.
- ChatGPT is not connected. Custom MCP connectors need a paid ChatGPT plan, and my account is on the free plan. The plugins I made through ChatGPT's Plugin Creator were local packages and never signed in, so they are not evidence of a working connection.
- Screenshots: `claude.png` (Claude sign-in and notes). There is no ChatGPT screenshot, because the free plan does not allow the connection.
- Defence: link to be added once recorded.

## Changes made in this session

- Added email and password sign-in at `/auth/login`, and a consent page at `/auth/consent`. The Allow answer sends the signed authorization query (`oauth_query`).
- New accounts get a personal company, with the creator as `admin`.
- The client-metadata fetcher requires HTTPS (plain HTTP only for localhost), refuses redirects, and returns the response to the CIMD plugin.
- Added a home page at `/` that points to `/auth/login` and `/mcp`.

## Security review (open items)

- Sign-up is open: anyone can create an account, and each account gets its own company. This is fine for the bootcamp but should be restricted for a real client.
- The metadata fetcher does not handle 304 Not Modified: it treats it as an error. Caching and revalidation are not implemented.
- CORS was not reviewed. Token validation relies on `requireMcpAuth`.

## Defence outline (up to 5 minutes)

1. **It works (about 1 minute):** the Claude connector: sign in, Allow, save a note, list notes, and `list_company_members` for the admin account. ChatGPT is not connected: the free plan does not allow custom connectors.
2. **One tool end to end (about 2 minutes):** `create_note` goes through `requireMcpAuth` (signature, issuer, audience), then the membership lookup, then `userContextStorage`, then the KV key `org:<orgId>:user:<userId>:note:<noteId>`.
3. **One tenant-isolation decision (about 1 minute):** the key includes company and user, and identity comes only from the verified token. Test: "stops user B from reading user A's note, by tool or by list".
4. **One change I made (about 1 minute):** `requireMcpAuth` checked tokens against Better Auth's base URL (`/api/auth`), but tokens are issued for `/mcp`. I fixed it by passing `{ resource: baseURL + "/mcp" }` in `src/index.ts`.

Be ready for: a missing or expired token, why the role is read on every request, and the open items above.

## Practice questions

Practice: 1 B, 2 C, 3 D, 4 A, 5 B, 6 C, 7 A, 8 D, 9 C, 10 A, 11 B, 12 D, 13 C, 14 B, 15 A

## Reflection

- What I learned: how MCP authorization works — the server as an OAuth resource server, discovery metadata, tokens on every request — and how Better Auth + D1 implement sign-in with companies and roles.
- What was hard and how I got past it: understanding that identity must come from the verified token on each request (not from tool arguments or module memory), and wiring `requireMcpAuth` so every tool knows who is calling.
- What I will learn next on my own: relational databases with Neon and row-level security in step 05.
