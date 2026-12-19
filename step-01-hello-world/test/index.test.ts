import { exports } from "cloudflare:workers";
import { expect, it } from "vite-plus/test";

type JsonRpcReply = {
	result?: {
		content?: Array<{ type: string; text?: string }>;
		structuredContent?: { greeting?: string };
	};
};

// The MCP endpoint may answer with plain JSON or with a server-sent event
// stream, so read whichever came back.
async function readReply(response: Response): Promise<JsonRpcReply> {
	const body = await response.text();
	if (response.headers.get("content-type")?.includes("text/event-stream")) {
		const data = body.split("\n").find((line) => line.startsWith("data: "));
		return JSON.parse(data?.slice("data: ".length) ?? "{}");
	}
	return JSON.parse(body);
}

async function callGreet(name: string, id: number): Promise<JsonRpcReply> {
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
			params: { name: "greet", arguments: { name } },
		}),
	});
	expect(response.status).toBe(200);
	return readReply(response);
}

it("keeps 20 concurrent greet calls apart", async () => {
	const names = Array.from({ length: 20 }, (_, i) => `learner-${i + 1}`);
	const replies = await Promise.all(
		names.map((name, i) => callGreet(name, i + 1)),
	);

	for (const [i, name] of names.entries()) {
		expect(replies[i].result?.structuredContent?.greeting).toBe(
			`Hello, ${name}! Welcome to Stockroom's sales assistant.`,
		);
	}
});
