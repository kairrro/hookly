import { db } from './db.js';
import { ModelError } from './model-error.js';
import { getSettings } from './settings.js';
import { money } from '#lib/money.js';

export function budget() {
	const { total } = db
		.prepare(
			`SELECT COALESCE(SUM(usd), 0) AS total FROM spend
			WHERE strftime('%Y-%m', created_at, 'localtime') = strftime('%Y-%m', 'now', 'localtime')`
		)
		.get();

	return { spent: total, limit: Number(getSettings().monthlyLimit) };
}

export const fits = (usd, { spent, limit } = budget()) => spent + usd <= limit + 1e-9;

export function overLimit(what, usd, advice = '') {
	const { spent, limit } = budget();
	const reason = spent >= limit ? 'Monthly limit reached' : `${what} (up to ${money(usd)}) would pass your monthly limit`;
	return new ModelError(`${reason}: ${money(spent)} of ${money(limit)} spent. Raise it in Settings${advice}.`);
}

// Every paid call books its estimate first, so two calls cannot slip past the limit together.
export const reserve = db.transaction((usd, model) => {
	if (!fits(usd)) return null;
	return db.prepare('INSERT INTO spend (usd, model) VALUES (?, ?)').run(usd, model).lastInsertRowid;
});

export const settle = (id, usd) => db.prepare('UPDATE spend SET usd = ? WHERE id = ?').run(usd, id);

export const release = (id) => db.prepare('DELETE FROM spend WHERE id = ?').run(id);

// Counts what a failed paid call may have cost. Returns that cost and the error to show.
export function failedCall(booking, estimate, error) {
	const cost = error.billed === false ? 0 : (error.cost ?? estimate);
	if (!cost) {
		release(booking);
		return { cost, error };
	}

	settle(booking, cost);
	const message = `${error.message.replace(/\.?$/, '.')} It may still have been billed, so ${money(cost)} was added to this month's spend.`;
	return { cost, error: new ModelError(message) };
}
