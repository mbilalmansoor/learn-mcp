-- Chunk 9: move the demo company from the flat staging table into the normalized tables.
-- Where one customer's city differs between order lines, the city on their newest order wins.
-- That is a choice, and it is why the flat sheet can't answer "where did Omar live in March?".

INSERT INTO sales.categories (org_id, name)
SELECT DISTINCT org_id, category
FROM staging.flat_sales
WHERE org_id = 'demo-company';

INSERT INTO sales.products (org_id, name, category_id, list_price)
SELECT f.org_id, f.product_name, c.id, MAX(f.unit_price)
FROM staging.flat_sales f
JOIN sales.categories c ON c.org_id = f.org_id AND c.name = f.category
WHERE f.org_id = 'demo-company'
GROUP BY f.org_id, f.product_name, c.id;

INSERT INTO sales.customers (org_id, name, email, city)
SELECT DISTINCT ON (org_id, customer_email)
	org_id, customer_name, customer_email, customer_city
FROM staging.flat_sales
WHERE org_id = 'demo-company'
ORDER BY org_id, customer_email, order_date DESC, id DESC;

INSERT INTO sales.orders (org_id, id, customer_id, order_date)
SELECT DISTINCT ON (f.order_id)
	f.org_id, f.order_id, c.id, f.order_date
FROM staging.flat_sales f
JOIN sales.customers c ON c.org_id = f.org_id AND c.email = f.customer_email
WHERE f.org_id = 'demo-company'
ORDER BY f.order_id, f.order_date;

INSERT INTO sales.order_items (org_id, order_id, product_id, quantity, unit_price)
SELECT f.org_id, f.order_id, p.id, f.quantity, f.unit_price
FROM staging.flat_sales f
JOIN sales.products p ON p.org_id = f.org_id AND p.name = f.product_name
WHERE f.org_id = 'demo-company';
