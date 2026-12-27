// Chunk 9 seed: copies the demo company's normalized sales into another company,
// so a real signed-in account can see data. Safe to run twice: rows that already
// exist are skipped (ON CONFLICT DO NOTHING).
// Usage: node --env-file=.dev.vars scripts/seed-company.mjs <target-org-id>
import pg from "pg";

const SOURCE = "demo-company";
const target = process.argv[2];
const url = process.env.DATABASE_URL;
if (!url || !target) {
	console.error("Usage: node --env-file=.dev.vars scripts/seed-company.mjs <target-org-id>");
	process.exit(1);
}
if (target === SOURCE) {
	console.error("The target must be a different company from the demo company.");
	process.exit(1);
}

const steps = [
	[
		"categories",
		`INSERT INTO sales.categories (org_id, name)
		 SELECT $1, name FROM sales.categories WHERE org_id = $2
		 ON CONFLICT DO NOTHING`,
	],
	[
		"products",
		`INSERT INTO sales.products (org_id, name, category_id, list_price)
		 SELECT $1, p.name, tc.id, p.list_price
		 FROM sales.products p
		 JOIN sales.categories sc ON sc.org_id = p.org_id AND sc.id = p.category_id
		 JOIN sales.categories tc ON tc.org_id = $1 AND tc.name = sc.name
		 WHERE p.org_id = $2
		 ON CONFLICT DO NOTHING`,
	],
	[
		"customers",
		`INSERT INTO sales.customers (org_id, name, email, city)
		 SELECT $1, name, email, city FROM sales.customers WHERE org_id = $2
		 ON CONFLICT DO NOTHING`,
	],
	[
		"orders",
		`INSERT INTO sales.orders (org_id, id, customer_id, order_date)
		 SELECT $1, o.id, tc.id, o.order_date
		 FROM sales.orders o
		 JOIN sales.customers sc ON sc.org_id = o.org_id AND sc.id = o.customer_id
		 JOIN sales.customers tc ON tc.org_id = $1 AND tc.email = sc.email
		 WHERE o.org_id = $2
		 ON CONFLICT DO NOTHING`,
	],
	[
		"order_items",
		`INSERT INTO sales.order_items (org_id, order_id, product_id, quantity, unit_price)
		 SELECT $1, oi.order_id, tp.id, oi.quantity, oi.unit_price
		 FROM sales.order_items oi
		 JOIN sales.products sp ON sp.org_id = oi.org_id AND sp.id = oi.product_id
		 JOIN sales.products tp ON tp.org_id = $1 AND tp.name = sp.name
		 WHERE oi.org_id = $2
		 ON CONFLICT DO NOTHING`,
	],
];

const client = new pg.Client({ connectionString: url });
client.on("error", (err) => console.error("connection error:", err.message));
await client.connect();

await client.query("BEGIN");
try {
	for (const [table, sql] of steps) {
		const result = await client.query(sql, [target, SOURCE]);
		console.log(`${table}: ${result.rowCount} row(s) copied`);
	}
	await client.query("COMMIT");
	console.log(`seeded ${target} from ${SOURCE}`);
} catch (err) {
	await client.query("ROLLBACK");
	console.error(`seed failed, nothing changed: ${err.message}`);
	process.exitCode = 1;
}
await client.end();
