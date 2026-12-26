import { defineConfig } from "drizzle-kit";

export default defineConfig({
	dialect: "sqlite",
	driver: "d1-http",
	dbCredential: {
		databaseId: "f8513b6e-9f69-42d4-89cd-278c05247779",
		token: "",
	},
	schema: "./src/db-schema.ts",
	out: "./migrations",
	migrations: {
		table: "__drizzle_migrations",
	},
});
