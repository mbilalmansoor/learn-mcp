// Run one ad-hoc SQL statement against the dev branch and print the rows.
// It runs inside a read-only transaction, so it can't change data.
// Usage: node --env-file=.dev.vars scripts/query.mjs "select ..."
import pg from "pg";

const url = process.env.DATABASE_URL;
const sql = process.argv[2];
if (!url || !sql) {
	console.error('Usage: node --env-file=.dev.vars scripts/query.mjs "select ..."');
	process.exit(1);
}

const client = new pg.Client({ connectionString: url });
client.on("error", (err) => console.error("connection error:", err.message));
await client.connect();
await client.query("BEGIN READ ONLY");
try {
	const { rows } = await client.query(sql);
	console.table(rows);
} finally {
	await client.query("ROLLBACK");
	await client.end();
}
