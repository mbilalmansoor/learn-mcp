# Step 02: Designing Good Tools

Live /mcp URL: https://learn-mcp-step-02.m-bilalmansoor999.workers.dev/mcp

## Run, test and deploy

- Install: `npm install`
- Run locally: `npm run dev` (`cf dev`). The MCP endpoint is at `http://localhost:5173/mcp`.
- Test: `npm test` (Vitest with Cloudflare's plugin; 20 concurrent `create_note` calls must each keep their own note).
- Typecheck: `npm run typecheck` (`cf workers types && tsc`).
- Deploy: `npx cf deploy`. The Worker is `learn-mcp-step-02`.
- Storage: Workers KV namespace `learn-mcp-step-02-notes`, bound as `NOTES` in `cloudflare.config.ts`.

## Practice questions

Practice: 1 B, 2 A, 3 C, 4 D, 5 A, 6 B, 7 D, 8 A, 9 C, 10 D, 11 A, 12 C, 13 D, 14 C, 15 B

## Reflection

- What I learned: how tool design drives what the model calls - precise names, descriptions and schemas for the notes toolset (list_notes, get_note, create_note, delete_note), with structured output, annotations, and the notes kept in Workers KV instead of Worker memory.
- What was hard and how I got past it: the copied step's first test run timed out on a cold start, and I had to see why notes can't live in a module-level Map once many copies of the Worker are running; I gave the test a longer timeout and bound a KV namespace as NOTES.
- What I will learn next on my own: resources and prompts, the other two MCP primitives, in step 03, starting with book lesson 17.1.
