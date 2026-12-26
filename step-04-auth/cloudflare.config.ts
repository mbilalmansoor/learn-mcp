import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
	worker: {
		name: "learn-mcp-step-04",
		compatibilityDate: "2026-12-26",
		entrypoint,
		observability: {
			enabled: true,
			logs: { enabled: true },
			traces: { enabled: true, headSamplingRate: 0.05 },
			issues: { enabled: true },
		},
		env: {
			NOTES: bindings.kv({ id: "a43cba3bf1564e9e93eb07a495de4fa2" }),
			// D1 auth database: Better Auth stores users, sessions, OAuth clients
			// and memberships here. Created with `cf d1 create --name ...`.
			DB: bindings.d1({ id: "f8513b6e-9f69-42d4-89cd-278c05247779", name: "learn-mcp-step-04-auth" }),
		},
	},
});
