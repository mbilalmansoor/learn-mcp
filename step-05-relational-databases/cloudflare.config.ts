import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
	worker: {
		name: "learn-mcp-step-05",
		compatibilityDate: "2026-12-27",
		entrypoint,
		observability: {
			enabled: true,
			logs: { enabled: true },
			traces: { enabled: true, headSamplingRate: 0.05 },
			issues: { enabled: true },
		},
		env: {
			// D1 auth database for step 5 (learn-mcp-step-05-auth).
			DB: bindings.d1({ id: "efe21bf3-a9c6-43e3-9369-ed416db4021b", name: "learn-mcp-step-05-auth" }),
		},
	},
});
