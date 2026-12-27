Live MCP URL: https://learn-mcp-step-05.m-bilalmansoor999.workers.dev/mcp

# Step 05 notes: relational databases and normal forms

## The flat sheet and its problems

Everything starts from `staging.flat_sales`, one row per order line. Each row repeats the customer's name, email and city, and the product's name, category and price.

- **Update anomaly.** Omar Ali's city differs between his order lines (Islamabad on some, Lahore on one). Change his city in one row and the others still disagree. `compare_designs` with the topic `customer_city` shows this.
- **Insert anomaly.** A product only exists in the sheet while some order line mentions it. A new product with no sales yet has nowhere to live.
- **Delete anomaly.** Deleting the last order line for a product also deletes the only record of that product's name, category and price.

## First normal form (1NF)

The rule: each cell holds one value, and there are no repeating groups such as "product1, product2" in one cell.

The flat sheet breaks this if a cell lists several products. The fix is one row per order line, which the flat sheet already uses for every product. Any row that packs several products into one cell must be split before loading.

## Second normal form (2NF)

The rule: when a key has several columns, every other column must depend on the whole key.

An order line is identified by `(order_id, product_id)`. `product_name` depends only on `product_id`, so it breaks 2NF. In the normalized design, product names live in `sales.products`, and `order_items` keeps only the keys plus quantity and price.

## Third normal form (3NF)

The rule: no column depends on another non-key column.

- A customer's city depends on the customer, not on the order. It moves to `sales.customers`.
- A category depends on the product, not on the order line. It moves to `sales.categories`, and products point to it.

## The copy we keep on purpose

`sales.order_items.unit_price` repeats the product's price. This breaks 3NF deliberately. A sale's price is a fact about that sale. If the catalogue price changes next year, last year's invoices must not change. `compare_designs` with `total_revenue` checks that the copy adds up to the same totals as the flat sheet.

## The design

```mermaid
erDiagram
  CATEGORIES ||--o{ PRODUCTS : groups
  CUSTOMERS ||--o{ ORDERS : places
  ORDERS ||--|{ ORDER_ITEMS : contains
  PRODUCTS ||--o{ ORDER_ITEMS : "sold in"
```

Every table has `org_id` in its primary key and in every foreign key, so a row can never point at another company's row.

## Practice

Practice: 1 C, 2 A, 3 D, 4 B, 5 A, 6 C, 7 B, 8 D, 9 A, 10 C, 11 D, 12 C, 13 B, 14 B, 15 A

## Not done

ChatGPT testing was skipped (no ChatGPT premium on this account).

## Reflection

- What I learned: how to design a sales database in Neon Postgres from a flat spreadsheet through 1NF, 2NF and 3NF, and how to expose it through fixed, parameterized read-only tools scoped to the caller's company.
- What was hard and how I got past it: spotting update/insert/delete anomalies in the flat sheet and knowing where each fact belongs; I mapped each anomaly to the exact normal form that fixes it.
- What I will learn next on my own: row-level security with Hyperdrive and paginated tools in step 06.
