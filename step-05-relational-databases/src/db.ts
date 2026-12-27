import { env } from "cloudflare:workers";
import pg from "pg";

// Runs one piece of work against the Neon business database, then closes the
// connection. A fresh connection per tool call keeps this simple. Step 6 adds
// Hyperdrive, which pools connections for you.
// The connection string is the DATABASE_URL Worker secret (or .dev.vars locally).
export async function withDb<T>(run: (db: pg.Client) => Promise<T>): Promise<T> {
	const url = (env as unknown as { DATABASE_URL?: string }).DATABASE_URL;
	if (!url) {
		throw new Error("DATABASE_URL is not set. Add it as a Worker secret or to .dev.vars.");
	}
	const db = new pg.Client({ connectionString: url });
	// Without this listener a dropped connection would crash the request as an unhandled error.
	db.on("error", (err) => console.error("neon connection error:", err.message));
	await db.connect();
	try {
		return await run(db);
	} finally {
		await db.end();
	}
}
