import { env } from "cloudflare:workers";
import { AsyncLocalStorage } from "node:async_hooks";
import { McpServer } from "@modelcontextprotocol/server";
import { createMcpHandler } from "agents/mcp/server";
import { requireMcpAuth } from "@better-auth/mcp";
import { createAuth } from "./auth";
import { z } from "zod";
import { consentPage, loginPage } from "./pages";
import { COMPARISONS, QUESTIONS, type ComparisonName, type QuestionName } from "./queries";
import { answerQuestion, compareDesigns } from "./questions";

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

type Column = { name: string; type: string; nullable: boolean };
type ForeignKey = {
	name: string;
	columns: string[];
	references: { table: string; columns: string[] };
};
type TableInfo = {
	name: string;
	columns: Column[];
	primaryKey: string[];
	foreignKeys: ForeignKey[];
};

// Reads the sales schema's structure: tables, columns, primary and foreign keys.
// It reads catalogue metadata only, never rows, so no company's data is returned.
async function describeSales(): Promise<TableInfo[]> {
	return withDb(async (db) => {
		const cols = await db.query<{
			table_name: string;
			column_name: string;
			data_type: string;
			is_nullable: string;
		}>(
			`SELECT table_name, column_name, data_type, is_nullable
			 FROM information_schema.columns
			 WHERE table_schema = 'sales'
			 ORDER BY table_name, ordinal_position`,
		);

		// pg_constraint keeps each key's columns in order, including multi-column keys.
		const keys = await db.query<{
			conname: string;
			contype: string;
			table_name: string;
			columns: string[];
			references_table: string | null;
			references_columns: string[] | null;
		}>(
			`SELECT c.conname, c.contype::text AS contype, rel.relname::text AS table_name,
			        ARRAY(SELECT a.attname::text FROM unnest(c.conkey) WITH ORDINALITY k(attnum, ord)
			              JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.attnum
			              ORDER BY k.ord) AS columns,
			        frel.relname::text AS references_table,
			        ARRAY(SELECT a.attname::text FROM unnest(c.confkey) WITH ORDINALITY k(attnum, ord)
			              JOIN pg_attribute a ON a.attrelid = c.confrelid AND a.attnum = k.attnum
			              ORDER BY k.ord) AS references_columns
			 FROM pg_constraint c
			 JOIN pg_class rel ON rel.oid = c.conrelid
			 JOIN pg_namespace n ON n.oid = rel.relnamespace
			 LEFT JOIN pg_class frel ON frel.oid = c.confrelid
			 WHERE n.nspname = 'sales' AND c.contype IN ('p', 'f')
			 ORDER BY rel.relname, c.conname`,
		);

		const tables = new Map<string, TableInfo>();
		for (const row of cols.rows) {
			let table = tables.get(row.table_name);
			if (!table) {
				table = { name: row.table_name, columns: [], primaryKey: [], foreignKeys: [] };
				tables.set(row.table_name, table);
			}
			table.columns.push({
				name: row.column_name,
				type: row.data_type,
				nullable: row.is_nullable === "YES",
			});
		}
		for (const key of keys.rows) {
			const table = tables.get(key.table_name);
			if (!table) continue;
			if (key.contype === "p") {
				table.primaryKey = key.columns;
			} else {
				table.foreignKeys.push({
					name: key.conname,
					columns: key.columns,
					references: {
						table: key.references_table ?? "",
						columns: key.references_columns ?? [],
					},
				});
			}
		}
		return [...tables.values()];
	});
}

// Builds the MCP server for one request. The factory runs per request, so
// every request gets its own McpServer and no request data is shared.
function createServer() {
	const server = new McpServer({
		name: "learn-mcp-step-05",
		version: "1.0.0",
	});

	// ---- Tools -----------------------------------------------------------

	server.registerTool(
		"describe_schema",
		{
			title: "Describe the sales schema",
			description:
				"Describes the sales database: its tables, their columns and types, primary keys, and foreign keys. Use it to explain how the data is organized before answering business questions. It returns structure only, never sales rows or company data.",
			inputSchema: z.object({}),
			annotations: { readOnlyHint: true },
		},
		async () => {
			getUserContext(); // refuse anything that is not signed in
			const tables = await describeSales();
			const text = tables
				.map((t) => {
					const cols = t.columns
						.map((c) => `${c.name} ${c.type}${c.nullable ? "" : " NOT NULL"}`)
						.join(", ");
					const pk = t.primaryKey.length ? `\n  primary key (${t.primaryKey.join(", ")})` : "";
					const fks = t.foreignKeys
						.map(
							(f) =>
								`\n  foreign key (${f.columns.join(", ")}) references ${f.references.table} (${f.references.columns.join(", ")})`,
						)
						.join("");
					return `${t.name}: ${cols}${pk}${fks}`;
				})
				.join("\n\n");
			return {
				content: [{ type: "text", text }],
				structuredContent: { tables },
			};
		},
	);

	server.registerTool(
		"answer_business_question",
		{
			title: "Answer a business question",
			description:
				"Answers one of a fixed set of sales questions for your company. Pick the question by name: monthly_revenue (revenue per month), top_products (products by revenue), best_customers (customers by spend), revenue_by_category (revenue per category), orders_by_city (orders per customer city), average_order_value (average order value per month), repeat_customers (customers with two or more orders), products_never_sold (catalogue products with no sales), units_by_month (units sold per month), or customers_by_city (customers per city). Use describe_schema first if you need to explain the design. It runs fixed queries only, so it cannot change data.",
			inputSchema: z.object({
				question: z
					.enum(Object.keys(QUESTIONS) as [QuestionName, ...QuestionName[]])
					.describe("Which named question to answer."),
				limit: z
					.number()
					.int()
					.min(1)
					.max(50)
					.default(10)
					.describe("How many rows to return, 1 to 50. Defaults to 10."),
			}),
			annotations: { readOnlyHint: true },
		},
		async ({ question, limit }) => {
			const { orgId } = getUserContext();
			const rows = await answerQuestion(orgId, question, limit);
			const text =
				rows.length === 0
					? `No data yet for ${question}. Your company may not have sales loaded.`
					: rows.map((r) => JSON.stringify(r)).join("\n");
			return {
				content: [{ type: "text", text }],
				structuredContent: { question, rows },
			};
		},
	);

	server.registerTool(
		"compare_designs",
		{
			title: "Compare the flat sheet with the normalized design",
			description:
				"Shows the same fact read two ways: from the flat sales sheet (staging.flat_sales) and from the normalized tables. Pick a topic: customer_city (customers whose city differs between sheet rows), total_revenue (the two totals should match), or product_price (products with more than one price in the sheet). Use it to explain why the normalized design matters. It is read-only.",
			inputSchema: z.object({
				topic: z
					.enum(Object.keys(COMPARISONS) as [ComparisonName, ...ComparisonName[]])
					.describe("Which fact to compare."),
			}),
			annotations: { readOnlyHint: true },
		},
		async ({ topic }) => {
			const { orgId } = getUserContext();
			const { flat, normalized } = await compareDesigns(orgId, topic);
			const show = (rows: Record<string, unknown>[]) =>
				rows.length === 0 ? "(no rows)" : rows.map((r) => JSON.stringify(r)).join("\n");
			const text = `Flat sheet (staging.flat_sales):\n${show(flat)}\n\nNormalized design (sales.*):\n${show(normalized)}`;
			return {
				content: [{ type: "text", text }],
				structuredContent: { topic, flat, normalized },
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
				"learn-mcp step 5\n\nSign in at /auth/login.\nThe MCP endpoint is /mcp.\n",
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
