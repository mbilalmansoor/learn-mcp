import { betterAuth } from "better-auth";
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { drizzle } from "drizzle-orm/d1";
import { jwt, organization } from "better-auth/plugins";
import { mcp } from "@better-auth/mcp";
import { cimd } from "@better-auth/cimd";
import * as schema from "./db-schema";
import { fetchClientMetadata } from "./client-metadata";

// Better Auth stores users, sessions, OAuth clients, keys and companies in D1.
// The schema tells Better Auth which D1 table is which model.
export function createAuth(db: D1Database, baseURL: string, secret: string) {
	const orm = drizzle(db, { schema });
	return betterAuth({
		database: drizzleAdapter(orm, {
			provider: "sqlite",
		}),
		secret,
		baseURL,
		emailAndPassword: { enabled: true },
		databaseHooks: {
			user: {
				create: {
					// Every new account gets its own company, and its creator is the admin.
					// Without a membership row, /mcp returns 403 for that user.
					after: async (user) => {
						const orgId = crypto.randomUUID();
						const now = new Date();
						await orm.insert(schema.organization).values({
							id: orgId,
							name: `${user.name || user.email}'s company`,
							slug: `personal-${orgId.slice(0, 8)}`,
							createdAt: now,
						});
						await orm.insert(schema.member).values({
							id: crypto.randomUUID(),
							organizationId: orgId,
							userId: user.id,
							role: "admin",
							createdAt: now,
						});
					},
				},
			},
		},
		plugins: [
			jwt(),
			mcp({
				loginPage: "/auth/login",
				consentPage: "/auth/consent",
				resource: baseURL + "/mcp",
			}),
			cimd({
				fetchClientMetadataResource: (input: RequestInfo | URL) => fetchClientMetadata(input),
				metadataProfile: "mcp-2026-07-28",
			}),
			organization(),
		],
	});
}
