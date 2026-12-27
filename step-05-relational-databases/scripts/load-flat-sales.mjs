// Chunk 7 loader: reads data/flat_sales.csv into staging.flat_sales for the
// demo company. It replaces that company's earlier load, so running it twice
// doesn't double the rows.
// Usage: node --env-file=.dev.vars scripts/load-flat-sales.mjs
import pg from "pg";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const csvPath = path.join(here, "..", "data", "flat_sales.csv");
const ORG = "demo-company";

const url = process.env.DATABASE_URL;
if (!url) {
	console.error("DATABASE_URL is not set. Add it to .dev.vars first.");
	process.exit(1);
}

const [header, ...lines] = (await readFile(csvPath, "utf8")).trim().split(/\r?\n/);
const columns = header.split(",");
const rows = lines.map((line) => {
	const values = line.split(",");
	return Object.fromEntries(columns.map((c, i) => [c, values[i]]));
});

const client = new pg.Client({ connectionString: url });
client.on("error", (err) => console.error("connection error:", err.message));
await client.connect();

await client.query("BEGIN");
try {
	await client.query("DELETE FROM staging.flat_sales WHERE org_id = $1", [ORG]);
	for (const r of rows) {
		await client.query(
			`INSERT INTO staging.flat_sales
				(org_id, order_id, order_date, customer_name, customer_email, customer_city,
				 product_name, category, unit_price, quantity)
			 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
			[
				ORG,
				Number(r.order_id),
				r.order_date,
				r.customer_name,
				r.customer_email,
				r.customer_city,
				r.product_name,
				r.category,
				r.unit_price,
				Number(r.quantity),
			],
		);
	}
	await client.query("COMMIT");
	console.log(`loaded ${rows.length} order lines for ${ORG}`);
} catch (err) {
	await client.query("ROLLBACK");
	console.error(`load failed, nothing changed: ${err.message}`);
	process.exitCode = 1;
}
await client.end();
