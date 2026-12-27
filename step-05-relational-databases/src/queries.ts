// Every SQL statement the server can run, in one place. No imports here, so the
// tests can read these strings without starting the Worker.
//
// Rules: the model never writes SQL. Each statement is fixed and reviewed.
// $1 is always the signed-in company's org_id (from the verified token), and
// $2 is the row limit (checked by Zod). Every table join repeats org_id, so a
// row from another company can never match.

export const QUESTIONS = {
	monthly_revenue: {
		description: "Revenue per month, newest month first.",
		sql: `SELECT to_char(date_trunc('month', o.order_date), 'YYYY-MM') AS month,
		             SUM(oi.quantity * oi.unit_price)::text AS revenue
		      FROM sales.orders o
		      JOIN sales.order_items oi ON oi.org_id = o.org_id AND oi.order_id = o.id
		      WHERE o.org_id = $1
		      GROUP BY date_trunc('month', o.order_date)
		      ORDER BY date_trunc('month', o.order_date) DESC
		      LIMIT $2`,
	},
	top_products: {
		description: "Products ranked by revenue, with units sold.",
		sql: `SELECT p.name AS product,
		             SUM(oi.quantity)::text AS units,
		             SUM(oi.quantity * oi.unit_price)::text AS revenue
		      FROM sales.order_items oi
		      JOIN sales.products p ON p.org_id = oi.org_id AND p.id = oi.product_id
		      WHERE oi.org_id = $1
		      GROUP BY p.id, p.name
		      ORDER BY SUM(oi.quantity * oi.unit_price) DESC
		      LIMIT $2`,
	},
	best_customers: {
		description: "Customers ranked by total spend, with their order count and current city.",
		sql: `SELECT c.name AS customer, c.city,
		             COUNT(DISTINCT o.id)::text AS orders,
		             SUM(oi.quantity * oi.unit_price)::text AS spent
		      FROM sales.customers c
		      JOIN sales.orders o ON o.org_id = c.org_id AND o.customer_id = c.id
		      JOIN sales.order_items oi ON oi.org_id = o.org_id AND oi.order_id = o.id
		      WHERE c.org_id = $1
		      GROUP BY c.id, c.name, c.city
		      ORDER BY SUM(oi.quantity * oi.unit_price) DESC
		      LIMIT $2`,
	},
	revenue_by_category: {
		description: "Revenue per product category, largest first.",
		sql: `SELECT cat.name AS category,
		             SUM(oi.quantity * oi.unit_price)::text AS revenue
		      FROM sales.order_items oi
		      JOIN sales.products p ON p.org_id = oi.org_id AND p.id = oi.product_id
		      JOIN sales.categories cat ON cat.org_id = p.org_id AND cat.id = p.category_id
		      WHERE oi.org_id = $1
		      GROUP BY cat.id, cat.name
		      ORDER BY SUM(oi.quantity * oi.unit_price) DESC
		      LIMIT $2`,
	},
	orders_by_city: {
		description: "Number of orders per customer city, most orders first.",
		sql: `SELECT c.city, COUNT(DISTINCT o.id)::text AS orders
		      FROM sales.orders o
		      JOIN sales.customers c ON c.org_id = o.org_id AND c.id = o.customer_id
		      WHERE o.org_id = $1
		      GROUP BY c.city
		      ORDER BY COUNT(DISTINCT o.id) DESC
		      LIMIT $2`,
	},
	average_order_value: {
		description: "Average order value per month (order total = sum of its lines).",
		sql: `SELECT to_char(date_trunc('month', t.order_date), 'YYYY-MM') AS month,
		             ROUND(AVG(t.total), 2)::text AS average_order_value
		      FROM (
		        SELECT o.order_date, SUM(oi.quantity * oi.unit_price) AS total
		        FROM sales.orders o
		        JOIN sales.order_items oi ON oi.org_id = o.org_id AND oi.order_id = o.id
		        WHERE o.org_id = $1
		        GROUP BY o.org_id, o.id, o.order_date
		      ) t
		      GROUP BY date_trunc('month', t.order_date)
		      ORDER BY date_trunc('month', t.order_date) DESC
		      LIMIT $2`,
	},
	repeat_customers: {
		description: "Customers with two or more orders, most orders first.",
		sql: `SELECT c.name AS customer, c.city, COUNT(o.id)::text AS orders
		      FROM sales.customers c
		      JOIN sales.orders o ON o.org_id = c.org_id AND o.customer_id = c.id
		      WHERE c.org_id = $1
		      GROUP BY c.id, c.name, c.city
		      HAVING COUNT(o.id) >= 2
		      ORDER BY COUNT(o.id) DESC, c.name
		      LIMIT $2`,
	},
	products_never_sold: {
		description: "Products in the catalogue that have no order lines yet.",
		sql: `SELECT p.name AS product, p.list_price::text AS list_price
		      FROM sales.products p
		      LEFT JOIN sales.order_items oi ON oi.org_id = p.org_id AND oi.product_id = p.id
		      WHERE p.org_id = $1 AND oi.product_id IS NULL
		      ORDER BY p.name
		      LIMIT $2`,
	},
	units_by_month: {
		description: "Units sold per month, newest month first.",
		sql: `SELECT to_char(date_trunc('month', o.order_date), 'YYYY-MM') AS month,
		             SUM(oi.quantity)::text AS units
		      FROM sales.orders o
		      JOIN sales.order_items oi ON oi.org_id = o.org_id AND oi.order_id = o.id
		      WHERE o.org_id = $1
		      GROUP BY date_trunc('month', o.order_date)
		      ORDER BY date_trunc('month', o.order_date) DESC
		      LIMIT $2`,
	},
	customers_by_city: {
		description: "Number of customers per city, largest first.",
		sql: `SELECT c.city, COUNT(*)::text AS customers
		      FROM sales.customers c
		      WHERE c.org_id = $1
		      GROUP BY c.city
		      ORDER BY COUNT(*) DESC, c.city
		      LIMIT $2`,
	},
} as const;

export type QuestionName = keyof typeof QUESTIONS;

// Compare designs: the same fact read from the flat sheet and from the normalized
// tables. Each statement takes only $1 (org_id). Used to show the anomalies.
export const COMPARISONS = {
	customer_city: {
		description: "Customers whose city differs between order lines in the flat sheet, and the one city the normalized table keeps.",
		flat: `SELECT customer_email AS customer,
		             COUNT(DISTINCT customer_city)::text AS cities_in_flat_sheet
		      FROM staging.flat_sales
		      WHERE org_id = $1
		      GROUP BY customer_email
		      HAVING COUNT(DISTINCT customer_city) > 1
		      ORDER BY customer_email`,
		normalized: `SELECT email AS customer, city AS city_in_normalized_db
		      FROM sales.customers
		      WHERE org_id = $1
		      ORDER BY email`,
	},
	total_revenue: {
		description: "Total revenue from the flat sheet and from the normalized order lines. The two should match.",
		flat: `SELECT SUM(quantity * unit_price)::text AS total_revenue
		      FROM staging.flat_sales
		      WHERE org_id = $1`,
		normalized: `SELECT SUM(quantity * unit_price)::text AS total_revenue
		      FROM sales.order_items
		      WHERE org_id = $1`,
	},
	product_price: {
		description: "Products whose price differs between flat-sheet lines, and the one list price the normalized table keeps.",
		flat: `SELECT product_name AS product,
		             COUNT(DISTINCT unit_price)::text AS prices_in_flat_sheet
		      FROM staging.flat_sales
		      WHERE org_id = $1
		      GROUP BY product_name
		      HAVING COUNT(DISTINCT unit_price) > 1
		      ORDER BY product_name`,
		normalized: `SELECT name AS product, list_price::text AS list_price_in_normalized_db
		      FROM sales.products
		      WHERE org_id = $1
		      ORDER BY name`,
	},
} as const;

export type ComparisonName = keyof typeof COMPARISONS;
