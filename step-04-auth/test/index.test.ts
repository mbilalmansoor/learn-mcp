import { env } from "cloudflare:workers";
import { expect, it } from "vite-plus/test";
import { mcpHandler, userContextStorage } from "../src/index";

type ToolResult<T> = {
	result?: {
		content?: Array<{ type: string; text?: string }>;
		structuredContent?: T;
		isError?: boolean;
	};
	error?: { code: number; message: string; data?: unknown };
};

type Who = { userId: string; orgId: string; role: "member" | "admin" };

const ALICE: Who = { userId: "user-alice", orgId: "org-a", role: "member" };
const BOB: Who = { userId: "user-bob", orgId: "org-b", role: "member" };
const ADMIN: Who = { userId: "user-admin", orgId: "org-a", role: "admin" };

async function readReply<T>(response: Response): Promise<ToolResult<T>> {
	const body = await response.text();
	if (response.headers.get("content-type")?.includes("text/event-stream")) {
		const data = body.split("\n").find((line) => line.startsWith("data: "));
		return JSON.parse(data?.slice("data: ".length) ?? "{}");
	}
	return JSON.parse(body);
}

// Calls the MCP handler directly, with the identity set the way the real
// sign-in path sets it. Sign-in itself is not covered here.
async function send<T>(who: Who, body: unknown): Promise<ToolResult<T>> {
	return userContextStorage.run(
		{ userId: who.userId, orgId: who.orgId, role: who.role },
		async () => {
			const response = await mcpHandler(
				new Request("https://example.com/mcp", {
					method: "POST",
					headers: {
						"content-type": "application/json",
						accept: "application/json, text/event-stream",
					},
					body: JSON.stringify(body),
				}),
				env,
				{} as ExecutionContext,
			);
			expect(response.status).toBe(200);
			return readReply<T>(response);
		},
	);
}

function callTool<T>(who: Who, name: string, args: Record<string, unknown>, id: number) {
	return send<T>(who, {
		jsonrpc: "2.0",
		id,
		method: "tools/call",
		params: { name, arguments: args },
	});
}

function readResource<T>(who: Who, uri: string, id: number) {
	return send<T>(who, {
		jsonrpc: "2.0",
		id,
		method: "resources/read",
		params: { uri },
	});
}

it("keeps 20 concurrent create_note calls apart", async () => {
	const texts = Array.from({ length: 20 }, (_, i) => `note number ${i + 1}`);
	const created = await Promise.all(
		texts.map((text, i) => callTool<{ id: string }>(ALICE, "create_note", { text }, i + 1)),
	);
	const ids = created.map((reply) => reply.result?.structuredContent?.id);
	expect(ids.every((id) => typeof id === "string")).toBe(true);
	expect(new Set(ids).size).toBe(20);

	for (const [i, id] of ids.entries()) {
		const got = await callTool<{ text: string }>(ALICE, "get_note", { id }, 100 + i);
		expect(got.result?.structuredContent?.text).toBe(texts[i]);
	}
}, 20_000);

it("returns a recoverable error for a missing note", async () => {
	const reply = await callTool(ALICE, "get_note", { id: "does-not-exist" }, 1);
	expect(reply.result?.isError).toBe(true);
	expect(reply.result?.content?.[0]?.text).toContain("list_notes");
});

it("stops user B from reading user A's note, by tool or by list", async () => {
	const created = await callTool<{ id: string }>(
		ALICE,
		"create_note",
		{ text: "secret note from alice" },
		1,
	);
	const aliceNoteId = created.result?.structuredContent?.id;
	expect(typeof aliceNoteId).toBe("string");

	const bobRead = await callTool(BOB, "get_note", { id: aliceNoteId }, 2);
	expect(bobRead.result?.isError).toBe(true);

	const bobList = await callTool<{ notes: Array<{ id: string }> }>(BOB, "list_notes", {}, 3);
	const bobNoteIds = bobList.result?.structuredContent?.notes?.map((n) => n.id) ?? [];
	expect(bobNoteIds).not.toContain(aliceNoteId);
});

it("stops user B from reading user A's note as a resource", async () => {
	const created = await callTool<{ id: string }>(
		ALICE,
		"create_note",
		{ text: "resource secret from alice" },
		1,
	);
	const aliceNoteId = created.result?.structuredContent?.id;
	expect(typeof aliceNoteId).toBe("string");

	const bobResource = await readResource(BOB, `note://${aliceNoteId}`, 2);
	expect(bobResource.error?.message).toContain("not found");
	expect(bobResource.result).toBeUndefined();
});

it("rejects a member calling the admin-only list_company_members tool", async () => {
	const reply = await callTool(ALICE, "list_company_members", {}, 1);
	expect(reply.result?.isError).toBe(true);
	expect(reply.result?.content?.[0]?.text).toContain("not an admin");
});

it("lets an admin past the role check on list_company_members", async () => {
	const reply = await callTool(ADMIN, "list_company_members", {}, 1);
	// Whether the D1 query succeeds depends on the test database having the
	// auth tables. Here we only check that the role check let the admin through.
	expect(reply.result?.content?.[0]?.text ?? "").not.toContain("not an admin");
});
