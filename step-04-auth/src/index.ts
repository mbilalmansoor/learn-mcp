import { env } from "cloudflare:workers";
import { AsyncLocalStorage } from "node:async_hooks";
import {
	McpServer,
	ResourceNotFoundError,
	ResourceTemplate,
} from "@modelcontextprotocol/server";
import { createMcpHandler } from "agents/mcp/server";
import { requireMcpAuth } from "@better-auth/mcp";
import { createAuth } from "./auth";
import { z } from "zod";
import { consentPage, loginPage } from "./pages";

type UserContext = {
	userId: string;
	orgId: string;
	role: string;
};

// Request-scoped identity, set from the verified token before the MCP handler
// runs. Every tool reads it with getUserContext(). AsyncLocalStorage keeps it
// separate per request even when several requests share one Worker copy.
export const userContextStorage = new AsyncLocalStorage<UserContext>();

function getUserContext(): UserContext {
	const ctx = userContextStorage.getStore();
	if (!ctx) throw new Error("No authenticated user context");
	return ctx;
}

// Notes live in Workers KV, keyed by company and owner, so no user can reach
// another user's notes: org:<orgId>:user:<userId>:note:<noteId>
function noteKey(orgId: string, userId: string, noteId: string): string {
	return `org:${orgId}:user:${userId}:note:${noteId}`;
}

type Note = { id: string; text: string; createdAt: string };

async function readNote(orgId: string, userId: string, id: string): Promise<Note | null> {
	const raw = await env.NOTES.get(noteKey(orgId, userId, id));
	return raw === null ? null : (JSON.parse(raw) as Note);
}

// Reads every note belonging to the caller, newest first.
async function allNotes(orgId: string, userId: string): Promise<Note[]> {
	const all: Note[] = [];
	let cursor: string | undefined;
	const prefix = `org:${orgId}:user:${userId}:note:`;
	do {
		const page = await env.NOTES.list({ prefix, cursor });
		const batch = await Promise.all(
			page.keys.map((key) => {
				const id = key.name.slice(prefix.length);
				return readNote(orgId, userId, id);
			}),
		);
		for (const note of batch) {
			if (note !== null) all.push(note);
		}
		cursor = page.list_complete ? undefined : page.cursor;
	} while (cursor !== undefined);
	return all.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

function preview(text: string): string {
	return text.length > 80 ? `${text.slice(0, 80)}...` : text;
}

const noteId = z
	.string()
	.min(1)
	.max(64)
	.describe("The note id, as returned by list_notes or create_note.");

// Builds the MCP server for one request. The factory runs per request, so
// every request gets its own McpServer and no request data is shared.
function createServer() {
	const server = new McpServer({
		name: "learn-mcp-step-04",
		version: "1.0.0",
	});

	// ---- Resources -------------------------------------------------------

	server.registerResource(
		"note",
		new ResourceTemplate("note://{id}", {
			list: async () => {
				const { userId, orgId } = getUserContext();
				const notes = await allNotes(orgId, userId);
				return {
					resources: notes.map((note) => ({
						uri: `note://${note.id}`,
						name: preview(note.text),
						description: `Saved ${note.createdAt}`,
						mimeType: "text/plain",
					})),
				};
			},
		}),
		{
			title: "Note",
			description: "One of your saved notes, as plain text.",
			mimeType: "text/plain",
		},
		async (uri, variables) => {
			const { userId, orgId } = getUserContext();
			const id = String(variables.id);
			const note = await readNote(orgId, userId, id);
			if (note === null) {
				throw new ResourceNotFoundError(uri.href);
			}
			return {
				contents: [
					{
						uri: uri.href,
						mimeType: "text/plain",
						text: `${note.text}\n(saved ${note.createdAt}, id ${note.id})`,
					},
				],
			};
		},
	);

	// ---- Prompt ----------------------------------------------------------

	server.registerPrompt(
		"summarize_notes",
		{
			title: "Summarize my notes",
			description:
				"Asks the assistant to summarize saved notes, optionally only those mentioning a topic.",
			argsSchema: z.object({
				topic: z
					.string()
					.max(100)
					.optional()
					.describe(
						"Only summarize notes that mention this word. Omit it to summarize all notes.",
					),
			}),
		},
		({ topic }) => {
			const scope = topic
				? `the notes that mention "${topic}"`
				: "all of my saved notes";
			return {
				messages: [
					{
						role: "user",
						content: {
							type: "text",
							text:
								`Summarize ${scope}. Use the list_notes tool to find them, ` +
								"then get_note or the note://{id} resource to read each one. " +
								"Group related points and keep the summary short.",
						},
					},
				],
			};
		},
	);

	// ---- Tools -----------------------------------------------------------

	server.registerTool(
		"list_notes",
		{
			title: "List notes",
			description:
				"Lists your saved notes, newest first, as id, short preview and date. Use it to find a note's id before calling get_note or delete_note. It does NOT return the full text - use get_note for that.",
			inputSchema: z.object({
				limit: z
					.number()
					.int()
					.min(1)
					.max(50)
					.default(20)
					.describe("Maximum notes to return, 1 to 50. Defaults to 20."),
			}),
			outputSchema: z.object({
				notes: z.array(
					z.object({
						id: z.string(),
						preview: z.string(),
						createdAt: z.string(),
					}),
				),
				count: z.number().int(),
			}),
			annotations: { readOnlyHint: true },
		},
		async ({ limit }) => {
			const { userId, orgId } = getUserContext();
			const notes = (await allNotes(orgId, userId)).slice(0, limit).map((note) => ({
				id: note.id,
				preview: preview(note.text),
				createdAt: note.createdAt,
			}));

			const text =
				notes.length === 0
					? "No notes yet. Use create_note to add one."
					: notes
							.map((n) => `- ${n.id} (${n.createdAt}): ${n.preview}`)
							.join("\n");
			return {
				content: [{ type: "text", text }],
				structuredContent: { notes, count: notes.length },
			};
		},
	);

	server.registerTool(
		"get_note",
		{
			title: "Get a note",
			description:
				"Returns one of your notes' full text and date by id. Use it when you already have an id from list_notes or create_note; to find a note without an id, call list_notes first.",
			inputSchema: z.object({ id: noteId }),
			outputSchema: z.object({
				id: z.string(),
				text: z.string(),
				createdAt: z.string(),
			}),
			annotations: { readOnlyHint: true },
		},
		async ({ id }) => {
			const { userId, orgId } = getUserContext();
			const note = await readNote(orgId, userId, id);
			if (note === null) {
				return {
					content: [
						{
							type: "text",
							text: `No note has the id "${id}". Use list_notes to see the ids that exist.`,
						},
					],
					isError: true,
				};
			}
			return {
				content: [
					{
						type: "text",
						text: `${note.text}\n(saved ${note.createdAt}, id ${note.id})`,
					},
				],
				structuredContent: note,
			};
		},
	);

	server.registerTool(
		"create_note",
		{
			title: "Create a note",
			description:
				"Saves a new note for you and returns its id. Use it whenever the user wants to remember, save or jot something down. The id it returns is what get_note and delete_note need.",
			inputSchema: z.object({
				text: z
					.string()
					.min(1)
					.max(2000)
					.describe("The note's text, up to 2000 characters."),
			}),
			outputSchema: z.object({ id: z.string(), createdAt: z.string() }),
			annotations: {
				readOnlyHint: false,
				destructiveHint: false,
				idempotentHint: false,
			},
		},
		async ({ text }) => {
			const { userId, orgId } = getUserContext();
			const note: Note = {
				id: crypto.randomUUID(),
				text,
				createdAt: new Date().toISOString(),
			};
			await env.NOTES.put(noteKey(orgId, userId, note.id), JSON.stringify(note));
			// Tell clients holding a subscriptions/listen stream that the list changed.
			mcpHandler.notify.resourcesChanged();
			return {
				content: [{ type: "text", text: `Created note ${note.id}.` }],
				structuredContent: { id: note.id, createdAt: note.createdAt },
			};
		},
	);

	server.registerTool(
		"delete_note",
		{
			title: "Delete a note",
			description:
				"Permanently deletes one of your own notes by id. Use it only when the user asks to remove a note; get the id from list_notes first if you don't have it. It does NOT delete several notes at once - call it once per id.",
			inputSchema: z.object({ id: noteId }),
			outputSchema: z.object({ id: z.string(), deleted: z.boolean() }),
			annotations: {
				readOnlyHint: false,
				destructiveHint: true,
				idempotentHint: true,
			},
		},
		async ({ id }) => {
			const { userId, orgId } = getUserContext();
			const note = await readNote(orgId, userId, id);
			if (note === null) {
				return {
					content: [
						{
							type: "text",
							text: `No note has the id "${id}", so nothing was deleted. Use list_notes to find the right id.`,
						},
					],
					isError: true,
				};
			}
			await env.NOTES.delete(noteKey(orgId, userId, id));
			mcpHandler.notify.resourcesChanged();
			return {
				content: [{ type: "text", text: `Deleted note ${id}.` }],
				structuredContent: { id, deleted: true },
			};
		},
	);

	// Admin-only tool: lists the members of the caller's company.
	server.registerTool(
		"list_company_members",
		{
			title: "List company members",
			description:
				"Returns every member of your company with their role. Admin-only: members who call it get a clear error.",
			inputSchema: z.object({}),
			outputSchema: z.object({
				members: z.array(
					z.object({
						userId: z.string(),
						name: z.string().nullable(),
						email: z.string().nullable(),
						role: z.string(),
					}),
				),
			}),
			annotations: { readOnlyHint: true },
		},
		async () => {
			const { orgId, role } = getUserContext();
			if (role !== "admin") {
				return {
					content: [
						{
							type: "text",
							text: "You are not an admin. Only admins can list company members.",
						},
					],
					isError: true,
				};
			}
			const db = (env as unknown as { DB: D1Database }).DB;
			const result = await db
				.prepare(
					`SELECT m.user_id, u.name, u.email, m.role
					 FROM member m
					 JOIN user u ON u.id = m.user_id
					 WHERE m.organization_id = ?`,
				)
				.bind(orgId)
				.all();
			const members = (result.results as Array<{
				user_id: string;
				name: string | null;
				email: string | null;
				role: string;
			}>).map((m) => ({
				userId: m.user_id,
				name: m.name,
				email: m.email,
				role: m.role,
			}));
			return {
				content: [
					{ type: "text", text: `Your company has ${members.length} member(s).` },
				],
				structuredContent: { members },
			};
		},
	);

	return server;
}

// Created once when the Worker starts. It holds no request data: the factory
// above builds a fresh server for each request. Exported so tests can call it
// with a user context they set themselves, without going through sign-in.
export const mcpHandler = createMcpHandler(createServer, { route: "/mcp" });

export default {
	async fetch(request, workerEnv, ctx) {
		const secret = (workerEnv as unknown as { BETTER_AUTH_SECRET?: string })
			.BETTER_AUTH_SECRET;
		// Fail closed: without the secret, nothing is served.
		if (!secret) {
			return new Response("Server is not configured: BETTER_AUTH_SECRET is missing.", {
				status: 500,
			});
		}

		const url = new URL(request.url);
		const baseURL = url.origin;
		const auth = createAuth(workerEnv.DB as unknown as D1Database, baseURL, secret);

		// Sign-in, OAuth and metadata endpoints are served by Better Auth.
		if (url.pathname.startsWith("/api/auth") || url.pathname.startsWith("/.well-known")) {
			return await auth.handler(request);
		}

		// Home page: where a plain sign-in lands. Tells the learner what to do next.
		if (url.pathname === "/" && request.method === "GET") {
			return new Response(
				"learn-mcp step 4\n\nSign in at /auth/login.\nThe MCP endpoint is /mcp.\n",
				{ headers: { "content-type": "text/plain; charset=utf-8" } },
			);
		}

		// Pages Better Auth redirects to during sign-in and consent.
		if (url.pathname === "/auth/login" && request.method === "GET") {
			return new Response(loginPage(), { headers: { "content-type": "text/html; charset=utf-8" } });
		}
		if (url.pathname === "/auth/consent" && request.method === "GET") {
			return new Response(consentPage(), { headers: { "content-type": "text/html; charset=utf-8" } });
		}

		if (url.pathname === "/mcp") {
			return await requireMcpAuth(auth, async (_req, claims) => {
				const userId = String(claims.sub ?? "");
				const db = workerEnv.DB as unknown as D1Database;

				// Pick the company: the one in the token, or the user's most recent one.
				// The role is always read from the membership table, never from the
				// token, so a demoted user loses rights on their next request.
				const tokenOrg = claims.org_id ? String(claims.org_id) : null;
				const membership = tokenOrg
					? await db
							.prepare(
								"SELECT organization_id, role FROM member WHERE user_id = ? AND organization_id = ?",
							)
							.bind(userId, tokenOrg)
							.first<{ organization_id: string; role: string }>()
					: await db
							.prepare(
								`SELECT organization_id, role FROM member WHERE user_id = ?
								 ORDER BY created_at DESC LIMIT 1`,
							)
							.bind(userId)
							.first<{ organization_id: string; role: string }>();

				if (!membership) {
					return new Response("Forbidden: you are not a member of this company.", {
						status: 403,
					});
				}

				const userContext: UserContext = {
					userId,
					orgId: membership.organization_id,
					role: membership.role,
				};

				return userContextStorage.run(userContext, () =>
					mcpHandler(request, workerEnv, ctx),
				);
			}, { resource: baseURL + "/mcp" })(request);
		}

		return new Response("Not found", { status: 404 });
	},
} satisfies ExportedHandler<Env>;
