-- Chunk 8: the normalized sales design (third normal form, with one copy kept on purpose).
-- Every table carries org_id, and every key and foreign key includes it, so a row
-- can never point at another company's row. Constraints enforce the rules,
-- so no code path (a tool, a script, a future import) can break them.

CREATE SCHEMA IF NOT EXISTS sales;

-- One row per customer. A customer's name, email and city are stored once, here.
CREATE TABLE sales.customers (
	org_id text NOT NULL CHECK (org_id <> ''),
	id bigint GENERATED ALWAYS AS IDENTITY,
	name text NOT NULL CHECK (name <> ''),
	email text NOT NULL CHECK (email <> ''),
	city text NOT NULL CHECK (city <> ''),
	PRIMARY KEY (org_id, id),
	UNIQUE (org_id, email)
);

-- One row per product category.
CREATE TABLE sales.categories (
	org_id text NOT NULL CHECK (org_id <> ''),
	id bigint GENERATED ALWAYS AS IDENTITY,
	name text NOT NULL CHECK (name <> ''),
	PRIMARY KEY (org_id, id),
	UNIQUE (org_id, name)
);

-- One row per product. Its category is a link, not a copy of the name.
CREATE TABLE sales.products (
	org_id text NOT NULL CHECK (org_id <> ''),
	id bigint GENERATED ALWAYS AS IDENTITY,
	name text NOT NULL CHECK (name <> ''),
	category_id bigint NOT NULL,
	list_price numeric(12, 2) NOT NULL CHECK (list_price >= 0),
	PRIMARY KEY (org_id, id),
	UNIQUE (org_id, name),
	FOREIGN KEY (org_id, category_id) REFERENCES sales.categories (org_id, id)
);

-- One row per order. Links to the customer; the customer's details are not repeated here.
CREATE TABLE sales.orders (
	org_id text NOT NULL CHECK (org_id <> ''),
	id integer NOT NULL,
	customer_id bigint NOT NULL,
	order_date date NOT NULL,
	PRIMARY KEY (org_id, id),
	FOREIGN KEY (org_id, customer_id) REFERENCES sales.customers (org_id, id)
);

-- One row per product on an order. unit_price is a copy on purpose: it is the
-- price the customer paid, and it must not change when the catalogue price does.
CREATE TABLE sales.order_items (
	org_id text NOT NULL CHECK (org_id <> ''),
	order_id integer NOT NULL,
	product_id bigint NOT NULL,
	quantity integer NOT NULL CHECK (quantity > 0),
	unit_price numeric(12, 2) NOT NULL CHECK (unit_price >= 0),
	PRIMARY KEY (org_id, order_id, product_id),
	FOREIGN KEY (org_id, order_id) REFERENCES sales.orders (org_id, id),
	FOREIGN KEY (org_id, product_id) REFERENCES sales.products (org_id, id)
);
