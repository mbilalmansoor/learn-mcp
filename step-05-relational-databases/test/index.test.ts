// Tests for the SQL behind the business tools. They read the statements from
// src/queries.ts and check the safety rules that must never break:
// one company per query, a row limit, no string-built SQL, and no writes.
// Running the statements against a real Neon branch is done by hand in Chunk 15,
// because a mock cannot catch a wrong join.
import { describe, expect, it } from "vitest";
import { COMPARISONS, QUESTIONS } from "../src/queries";

const WRITE_WORDS = /\b(insert|update|delete|drop|alter|truncate|create|grant|revoke)\b/i;

describe("business questions", () => {
	it("has exactly ten named questions", () => {
		expect(Object.keys(QUESTIONS)).toHaveLength(10);
	});

	for (const [name, q] of Object.entries(QUESTIONS)) {
		it(`${name} is scoped to one company and limited`, () => {
			expect(q.sql).toMatch(/org_id = \$1/);
			expect(q.sql).toContain("LIMIT $2");
		});

		it(`${name} is one read-only statement with no string-built values`, () => {
			expect(q.sql).not.toMatch(WRITE_WORDS);
			expect(q.sql).not.toContain("${");
			expect(q.sql.trim().endsWith(";")).toBe(false);
			expect(q.sql).not.toContain(";");
		});
	}
});

describe("design comparisons", () => {
	for (const [name, c] of Object.entries(COMPARISONS)) {
		it(`${name} reads both designs for one company, read-only`, () => {
			for (const sql of [c.flat, c.normalized]) {
				expect(sql).toMatch(/org_id = \$1/);
				expect(sql).not.toMatch(WRITE_WORDS);
				expect(sql).not.toContain("${");
				expect(sql).not.toContain(";");
			}
		});

		it(`${name} reads the flat sheet from staging and the new design from sales`, () => {
			expect(c.flat).toContain("staging.flat_sales");
			expect(c.normalized).toContain("sales.");
			expect(c.normalized).not.toContain("staging.");
		});
	}
});
