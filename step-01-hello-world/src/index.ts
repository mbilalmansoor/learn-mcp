import { McpServer } from "@modelcontextprotocol/server";
import { createMcpHandler } from "agents/mcp/server";
import { z } from "zod";

// The factory runs once per request, so every request gets its own McpServer
// and no request data is ever shared between concurrent calls.
function createServer() {
	const server = new McpServer({
		name: "learn-mcp-step-01",
		version: "1.0.0",
	});

	server.registerTool(
		"greet",
		{
			title: "Greet someone",
			description:
				"Returns a friendly greeting for a person's name. Use it when the user asks to be greeted, wants a hello message, or wants a welcome for someone.",
			inputSchema: z.object({
				name: z
					.string()
					.min(1)
					.describe('The person to greet, for example "Ayesha".'),
			}),
			outputSchema: z.object({ greeting: z.string() }),
			annotations: { readOnlyHint: true },
		},
		async ({ name }) => {
			const greeting = `Hello, ${name}! Welcome to Stockroom's sales assistant.`;
			return {
				content: [{ type: "text", text: greeting }],
				structuredContent: { greeting },
			};
		},
	);

	server.registerTool(
		"get_time",
		{
			title: "Get the current time",
			description:
				'Returns the current date and time. Use it for questions like "what time is it?" or "what is today\'s date?". Pass an IANA time zone such as "Asia/Karachi" to get the time there; without one it uses UTC.',
			inputSchema: z.object({
				timezone: z
					.string()
					.optional()
					.describe(
						'IANA time zone name, such as "Asia/Karachi" or "Europe/London". Omit it for UTC.',
					),
			}),
			outputSchema: z.object({ time: z.string(), timezone: z.string() }),
			annotations: { readOnlyHint: true },
		},
		async ({ timezone }) => {
			const timezoneName = timezone ?? "UTC";
			let time: string;
			try {
				time = new Intl.DateTimeFormat("en-US", {
					dateStyle: "full",
					timeStyle: "long",
					timeZone: timezoneName,
				}).format(new Date());
			} catch {
				return {
					content: [
						{
							type: "text",
							text: `Unknown time zone "${timezoneName}". Use an IANA name such as "Asia/Karachi".`,
						},
					],
					isError: true,
				};
			}
			return {
				content: [{ type: "text", text: `${time} (${timezoneName})` }],
				structuredContent: { time, timezone: timezoneName },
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
