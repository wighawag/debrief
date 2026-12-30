import {ERROR_LENGTHS, ERRORS_DEFAULTS} from '@etherplay/debrief/app';
import type {Part} from './types.ts';

async function idOf(...parts: string[]): Promise<string> {
	const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(parts)));
	return Array.from(new Uint8Array(hash).slice(0, 16), (byte) => byte.toString(16).padStart(2, '0')).join('');
}
const isText = (value: unknown, most: number): value is string => typeof value === 'string' && value.length <= most;

export const errors: Part = {
	path: 'errors',
	most: 16_000,
	uses: (app) => !!app.errors,
	async take({app, build, body: {message, stack, about}, db, today}) {
		if (!isText(message, ERROR_LENGTHS.message) || !message) return 400;
		if (!isText(stack, ERROR_LENGTHS.stack) || !isText(about, ERROR_LENGTHS.about)) return 400;
		const id = await idOf(app.name, build, message, stack);
		const known = await db
			.prepare('UPDATE debrief_errors SET times = times + 1, last_day = ? WHERE id = ? RETURNING id')
			.bind(today, id)
			.all();
		if (known.results.length) return 204;
		const {results} = await db
			.prepare('SELECT COUNT(*) AS n FROM debrief_errors WHERE app = ? AND first_day = ?')
			.bind(app.name, today)
			.all<{n: number}>();
		if (results[0].n >= (app.errors?.aDay ?? ERRORS_DEFAULTS.aDay)) return 429;
		await db
			.prepare(
				`INSERT INTO debrief_errors (id, app, build, message, stack, about, times, first_day, last_day)
					VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?) ON CONFLICT (id) DO UPDATE SET times = times + 1`,
			)
			.bind(id, app.name, build, message, stack, about, today, today)
			.all();
		return 204;
	},
	clean: (app, db, today) =>
		db
			.prepare('DELETE FROM debrief_errors WHERE app = ? AND last_day < ?')
			.bind(app.name, today - (app.errors?.keptDays ?? ERRORS_DEFAULTS.keptDays)),
};
