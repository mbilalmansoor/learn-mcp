// Chunk 5 smoke test: can this machine reach the Neon dev branch?
// Reads DATABASE_URL from the environment (node --env-file=.dev.vars).
// It prints the Postgres version and exits. It doesn't change any data.
import pg from "pg";

const url = process.env.DATABASE_URL;
if (!url) {
	console.error("DATABASE_URL is not set. Add it to .dev.vars first.");
	process.exit(1);
}

const client = new pg.Client({ connectionString: url });
// A dropped connection is logged, not left as an unhandled error.
client.on("error", (err) => console.error("connection error:", err.message));

await client.connect();
const { rows } = await client.query("select version()");
console.log(rows[0].version);
await client.end();
