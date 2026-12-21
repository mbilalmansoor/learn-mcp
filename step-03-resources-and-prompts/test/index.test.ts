import { exports } from "cloudflare:workers";
import { expect, it } from "vite-plus/test";

type ToolResult<T> = {
	result?: {
		content?: Array<{ type: string; text?: string }>;
		structuredContent?: T;
		isError?: boolean;
	};
};

// The MCP endpoint may answer with plain JSON or with a server-sent event
// stream, so read whichever came back.
async function readReply<T>(response: Response): Promise<ToolResult<T>> {
	const body = await response.text();
	if (response.headers.get("content-type")?.includes("text/event-stream")) {
		const data = body.split("\n").find((line) => line.startsWith("data: "));
		return JSON.parse(data?.slice("data: ".length) ?? "{}");
	}
	return JSON.parse(body);
}

async function callTool<T>(
	name: string,
	args: Record<string, unknown>,
	id: number,
): Promise<ToolResult<T>> {
	const response = await exports.default.fetch("https://example.com/mcp", {
		method: "POST",
		headers: {
			"content-type": "application/json",
			accept: "application/json, text/event-stream",
		},
		body: JSON.stringify({
			jsonrpc: "2.0",
			id,
			method: "tools/call",
			params: { name, arguments: args },
		}),
	});
	expect(response.status).toBe(200);
	return readReply<T>(response);
}

it(
	"keeps 20 concurrent create_note calls apart",
	async () => {
		const texts = Array.from({ length: 20 }, (_, i) => `note number ${i + 1}`);
		const created = await Promise.all(
			texts.map((text, i) =>
				callTool<{ id: string }>("create_note", { text }, i + 1),
			),
		);
		const ids = created.map((reply) => reply.result?.structuredContent?.id);
		expect(ids.every((id) => typeof id === "string")).toBe(true);
		expect(new Set(ids).size).toBe(20);

		for (const [i, id] of ids.entries()) {
			const got = await callTool<{ text: string }>(
				"get_note",
				{ id },
				100 + i,
			);
			expect(got.result?.structuredContent?.text).toBe(texts[i]);
		}
	},
	20_000,
);

it("lists the newest notes first, even with a small limit", async () => {
	const texts = ["first note", "second note", "third note"];
	for (const [i, text] of texts.entries()) {
		await callTool("create_note", { text }, 200 + i);
		// Keep the timestamps apart so the order is unambiguous.
		await new Promise((resolve) => setTimeout(resolve, 5));
	}
	const reply = await callTool<{ notes: Array<{ preview: string }> }>(
		"list_notes",
		{ limit: 2 },
		300,
	);
	const previews = reply.result?.structuredContent?.notes.map((n) => n.preview);
	expect(previews).toEqual(["third note", "second note"]);
});

it("returns a recoverable error for a missing note", async () => {
	const reply = await callTool("get_note", { id: "does-not-exist" }, 1);
	expect(reply.result?.isError).toBe(true);
	expect(reply.result?.content?.[0]?.text).toContain("list_notes");
});
