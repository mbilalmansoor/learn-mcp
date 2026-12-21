Live /mcp URL: https://learn-mcp-step-03.m-bilalmansoor999.workers.dev/mcp

# Step 03: Resources and Prompts

## Run, test and deploy

- Install: `npm install`
- Run locally: `npm run dev` (`cf dev`). The MCP endpoint is at `http://localhost:5173/mcp`.
- Test: `npm test` (Vitest with Cloudflare's plugin; 20 concurrent `create_note` calls must each keep their own note).
- Typecheck: `npm run typecheck` (`cf workers types && tsc`).
- Deploy: `npx cf deploy`. The Worker is `learn-mcp-step-03`.
- Storage: Workers KV namespace bound as `NOTES` in `cloudflare.config.ts`. This step has its own namespace, separate from step 2.

## What this step adds

- **Resource template** `note://{id}`: each note is readable as plain text, and `resources/list` shows every note.
- **Prompt** `summarize_notes`: one optional `topic` argument. Notes have no tag field, so the argument filters by a word the note mentions.
- The four notes tools stay, so the same data is reachable as tools and as resources.

## Setup status

- [x] Copied from step 02 (source, tests and config), Worker renamed to `learn-mcp-step-03`
- [x] New KV namespace created and its ID set in `cloudflare.config.ts`
- [x] `npm install`, `npm test` (3 of 3 passed) and `npm run typecheck` passed
- [x] Resource template `note://{id}` and the `summarize_notes` prompt added
- [x] Deployed with `npx cf deploy` (version `8b738274-be50-40eb-ac79-99e39ed771d5`)
- [x] List-changed notifications when notes are created or deleted

## Prompts vs skills over MCP

Why prompts are rarely used today: a prompt only does something when a person picks it from a menu, and every client draws that menu differently - or not at all. Its arguments are plain strings, it can't react to the conversation, and the server can't decide when it is useful. So the model never reaches for a prompt on its own, and most servers stopped shipping them once tools and resources covered the same ground. The spec still has them, and this step keeps `summarize_notes` small for exactly that reason.

How a skill served over MCP differs (step 10):

- **Who picks it:** the model loads a skill when it judges the task needs it; a prompt is only ever picked by the user.
- **When it loads:** on demand, mid-task, as `skill://` resources read with `resources/read`; a prompt is fixed before the conversation starts.
- **Why it travels better:** a skill is data the server serves (like a resource), so every client that can read resources gets it - no per-client menu UI needed.

## Tool, resource or prompt?

| Feature | Primitive | Why |
| --- | --- | --- |
| `list_notes` | Tool | The model decides when to search, and it passes parameters (`limit`); the result is paged and shaped for the model, not attached by a person. |
| `get_note` | Tool | The model fetches one note's full text mid-task, with an id it chose. The same note is also readable as `note://{id}`, but a resource is attached by the app or user, so the tool is the only way the model can pull it in on its own. |
| `create_note` | Tool | It writes to KV - a side effect, which resources and prompts must never have. |
| `delete_note` | Tool | A destructive side effect, so it needs the `destructiveHint` annotation a resource can't carry. |
| `note://{id}` (list + read) | Resource | Read-only data at a fixed address, for attaching a note to the conversation on purpose. |
| `summarize_notes` | Prompt | A message template a person starts from a menu; the server only fills in the argument. |

What could move: nothing should move in the tools or the resource - the same data being reachable as both a tool and a resource is deliberate, because clients differ in whether they show resources. The one weak spot is the prompt: in production, `summarize_notes` would ship as a skill over MCP (step 10), which the model can load when a summary is actually needed, instead of waiting for a person to pick it from a menu.

## Practice questions

Practice: 1 D, 2 A, 3 B, 4 C, 5 D, 6 A, 7 B, 8 C, 9 D, 10 B, 11 C, 12 B, 13 A, 14 D, 15 A

## Reflection

- What I learned: the three MCP primitives and who controls each - tools by the model, resources by the app or user, prompts by the user - and how the same notes are served all three ways.
- What was hard and how I got past it: a duplicate resource registration returned a 500 on every request; I bisected by disabling the new block, read the SDK's registration code, and found that two templates shared the name "note".
- What I will learn next on my own: how widgets reuse resources as `ui://` content (step 09), after step 04's sign-in.
