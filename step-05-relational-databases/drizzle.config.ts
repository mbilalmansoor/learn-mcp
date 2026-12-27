import { defineConfig } from "drizzle-kit";

export default defineConfig({
	dialect: "sqlite",
	driver: "d1-http",
	dbCredential: {
		// learn-mcp-step-05-auth
		databaseId: "efe21bf3-a9c6-43e3-9369-ed416db4021b",
		token: "",
	},
	schema: "./src/db-schema.ts",
	out: "./migrations",
	migrations: {
		table: "__drizzle_migrations",
	},
});
