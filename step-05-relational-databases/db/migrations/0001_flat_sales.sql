-- Chunk 7: the flat spreadsheet, loaded as it was delivered.
-- Every fact repeats on every order line here (customer name, email, city,
-- product name, category and price). That repetition is what 1NF to 3NF removes.
-- org_id tags the company, as it does on every business table from now on.

CREATE SCHEMA IF NOT EXISTS staging;

CREATE TABLE staging.flat_sales (
	id bigserial PRIMARY KEY,
	org_id text NOT NULL,
	order_id integer NOT NULL,
	order_date date NOT NULL,
	customer_name text NOT NULL,
	customer_email text NOT NULL,
	customer_city text NOT NULL,
	product_name text NOT NULL,
	category text NOT NULL,
	unit_price numeric(12, 2) NOT NULL,
	quantity integer NOT NULL
);
