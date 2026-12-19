# Step 01: Hello World

Live server: https://learn-mcp-step-01.m-bilalmansoor999.workers.dev/mcp

## Run, test and deploy

- Install: `npm install`
- Run locally: `npm run dev` (`cf dev`). The MCP endpoint is at `http://localhost:5173/mcp`.
- Test: `npm test` (Vitest with Cloudflare's plugin; 20 concurrent `greet` calls must each get their own reply).
- Typecheck: `npm run typecheck` (`cf workers types && tsc`).
- Deploy: `npx cf deploy` (needs `npx cf auth login` once). The Worker is `learn-mcp-step-01`.

## Practice questions

Practice: 1 B, 2 D, 3 A, 4 C, 5 A, 6 C, 7 B, 8 D, 9 B, 10 C, 11 D, 12 C, 13 A, 14 A, 15 D

## Reflection

- What I learned: how a stateless MCP server works on Cloudflare Workers: createMcpHandler once at module level, a factory that builds a fresh McpServer per request, and two tools (greet, get_time) tested in the Inspector and in Claude and ChatGPT.
- What was hard and how I got past it: the first deploy failed - the account had no workers.dev subdomain - and the first request after deploying returned a transient "error code: 1042"; after registering the subdomain and retrying, the live /mcp endpoint answered correctly.
- What I will learn next on my own: designing tools the model chooses correctly, starting with book lesson 17.2.
