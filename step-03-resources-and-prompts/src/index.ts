import { env } from "cloudflare:workers";
import {
	McpServer,
	ResourceNotFoundError,
	ResourceTemplate,
} from "@modelcontextprotocol/server";
import { createMcpHandler } from "agents/mcp/server";
import { z } from "zod";

// Notes live in Workers KV, not in the Worker's memory: Cloudflare runs many
// copies of the Worker, and a value kept in one copy's memory is invisible to
// the others (and gone when that copy shuts down).
const NOTE_PREFIX = "note:";

type Note = { id: string; text: string; createdAt: string };

async function readNote(id: string): Promise<Note | null> {
	const raw = await env.NOTES.get(NOTE_PREFIX + id);
	return raw === null ? null : (JSON.parse(raw) as Note);
}

// Reads every note, newest first. KV returns keys in key order, not by date,
// so callers that apply a limit must sort the full list first.
async function allNotes(): Promise<Note[]> {
	const all: Note[] = [];
	let cursor: string | undefined;
	do {
		const page = await env.NOTES.list({ prefix: NOTE_PREFIX, cursor });
		const batch = await Promise.all(
			page.keys.map((key) => readNote(key.name.slice(NOTE_PREFIX.length))),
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

// The factory runs once per request, so every request gets its own McpServer
// and no request data is ever shared between concurrent calls.
function createServer() {
	const server = new McpServer({
		name: "learn-mcp-step-03",
		version: "1.0.0",
	});

	// Resources: each note is readable at note://{id}. The app or the user
	// decides which notes to attach, so the list callback below lets a client
	// browse them without calling a tool.
	server.registerResource(
		"note",
		new ResourceTemplate("note://{id}", {
			list: async () => {
				const notes = await allNotes();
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
			description: "One saved note, as plain text.",
			mimeType: "text/plain",
		},
		async (uri, variables) => {
			const id = String(variables.id);
			const note = await readNote(id);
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

	// Prompt: a template the user picks, for example from a slash menu. Its
	// arguments are strings. Notes have no tag field, so `topic` is a word the
	// note must mention.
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

	server.registerTool(
		"list_notes",
		{
			title: "List notes",
			description:
				"Lists the saved notes, newest first, as id, short preview and date. Use it to find a note's id before calling get_note or delete_note. It does NOT return the full text - use get_note for that.",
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
			const notes = (await allNotes()).slice(0, limit).map((note) => ({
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
				"Returns one note's full text and date by id. Use it when you already have an id from list_notes or create_note; to find a note without an id, call list_notes first.",
			inputSchema: z.object({ id: noteId }),
			outputSchema: z.object({
				id: z.string(),
				text: z.string(),
				createdAt: z.string(),
			}),
			annotations: { readOnlyHint: true },
		},
		async ({ id }) => {
			const note = await readNote(id);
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
				"Saves a new note and returns its id. Use it whenever the user wants to remember, save or jot something down. The id it returns is what get_note and delete_note need.",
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
			const note: Note = {
				id: crypto.randomUUID(),
				text,
				createdAt: new Date().toISOString(),
			};
			await env.NOTES.put(NOTE_PREFIX + note.id, JSON.stringify(note));
			// Tell clients holding a subscriptions/listen stream that the
			// resource list changed, so they can re-list without reconnecting.
			handler.notify.resourcesChanged();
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
				"Permanently deletes one note by id. Use it only when the user asks to remove a note; get the id from list_notes first if you don't have it. It does NOT delete several notes at once - call it once per id.",
			inputSchema: z.object({ id: noteId }),
			outputSchema: z.object({ id: z.string(), deleted: z.boolean() }),
			annotations: {
				readOnlyHint: false,
				destructiveHint: true,
				idempotentHint: true,
			},
		},
		async ({ id }) => {
			const note = await readNote(id);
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
			await env.NOTES.delete(NOTE_PREFIX + id);
			handler.notify.resourcesChanged();
			return {
				content: [{ type: "text", text: `Deleted note ${id}.` }],
				structuredContent: { id, deleted: true },
			};
		},
	);

	return server;
}

// Created once when the Worker starts. It holds no request data: the factory
// above builds a fresh server for each request.
const handler = createMcpHandler(createServer, { route: "/mcp" });

export default {
	fetch(request, env, ctx) {
		return handler(request, env, ctx);
	},
} satisfies ExportedHandler;
