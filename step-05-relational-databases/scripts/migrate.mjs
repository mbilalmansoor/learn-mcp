// Chunk 6 migration runner. Applies each numbered .sql file in db/migrations/
// once, in name order, and records it in schema_migrations. Each file runs in
// its own transaction, so a failed file leaves nothing half-applied.
// Usage: node --env-file=.dev.vars scripts/migrate.mjs
import pg from "pg";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = path.join(here, "..", "db", "migrations");

const url = process.env.DATABASE_URL;
if (!url) {
	console.error("DATABASE_URL is not set. Add it to .dev.vars first.");
	process.exit(1);
}

const client = new pg.Client({ connectionString: url });
client.on("error", (err) => console.error("connection error:", err.message));
await client.connect();

await client.query(`
	CREATE TABLE IF NOT EXISTS schema_migrations (
		name text PRIMARY KEY,
		applied_at timestamptz NOT NULL DEFAULT now()
	)
`);

const applied = new Set(
	(await client.query("SELECT name FROM schema_migrations")).rows.map((r) => r.name),
);

const files = (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort();

let count = 0;
for (const file of files) {
	if (applied.has(file)) continue;
	const sql = await readFile(path.join(dir, file), "utf8");
	await client.query("BEGIN");
	try {
		await client.query(sql);
		await client.query("INSERT INTO schema_migrations (name) VALUES ($1)", [file]);
		await client.query("COMMIT");
		console.log(`applied ${file}`);
		count++;
	} catch (err) {
		await client.query("ROLLBACK");
		console.error(`failed ${file}: ${err.message}`);
		await client.end();
		process.exit(1);
	}
}

console.log(count === 0 ? "nothing to apply" : `${count} migration(s) applied`);
await client.end();
