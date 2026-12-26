import { betterAuth } from "better-auth";
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { drizzle } from "drizzle-orm/d1";
import { jwt, organization } from "better-auth/plugins";
import { mcp } from "@better-auth/mcp";
import { cimd } from "@better-auth/cimd";

// ONLY for `npx auth generate`, which writes the table schema. The Worker never
// imports this file, and the secret and URL below are placeholders, not real values.
export const auth = betterAuth({
	database: drizzleAdapter(drizzle(undefined as unknown as D1Database), {
		provider: "sqlite",
	}),
	secret: "generation-only-placeholder",
	baseURL: "https://example.com",
	plugins: [
		jwt(),
		mcp({
			loginPage: "/auth/login",
			consentPage: "/auth/consent",
			resource: "https://example.com/mcp",
		}),
		cimd({
			fetchClientMetadataResource: async (input: RequestInfo | URL) => {
				const res = await fetch(input);
				if (!res.ok) throw new Error(`Failed to fetch client metadata: ${res.status}`);
				return res.json();
			},
			metadataProfile: "mcp-2026-07-28",
		}),
		organization(),
	],
});
