import { withDb } from "./db";
import { COMPARISONS, QUESTIONS, type ComparisonName, type QuestionName } from "./queries";

// Runs one fixed statement for the signed-in company. The caller passes a name
// from the enum, never SQL, and orgId comes from the verified token.
export async function answerQuestion(
	orgId: string,
	question: QuestionName,
	limit: number,
): Promise<Record<string, unknown>[]> {
	const q = QUESTIONS[question];
	return withDb(async (db) => {
		const result = await db.query(q.sql, [orgId, limit]);
		return result.rows;
	});
}

// Runs the same fact against the flat sheet and the normalized tables.
export async function compareDesigns(
	orgId: string,
	topic: ComparisonName,
): Promise<{ flat: Record<string, unknown>[]; normalized: Record<string, unknown>[] }> {
	const c = COMPARISONS[topic];
	return withDb(async (db) => {
		const flat = await db.query(c.flat, [orgId]);
		const normalized = await db.query(c.normalized, [orgId]);
		return { flat: flat.rows, normalized: normalized.rows };
	});
}
