import {FEEDBACK_DEFAULTS} from '@etherplay/debrief/app';
import type {Part} from './types.ts';

export const feedback: Part = {
	path: 'feedback',
	// a character can take 6 in JSON, as \u0000
	most: 60_000,
	uses: (app) => !!app.feedback,
	async take({app, build, body, db, today}) {
		const limits = {...FEEDBACK_DEFAULTS, ...app.feedback};
		if (typeof body.said !== 'string' || typeof body.about !== 'string') return 400;
		const said = body.said.trim();
		const about = body.about.trim();
		if ((!said && !about) || said.length > limits.said || about.length > limits.about) return 400;
		const {results} = await db
			.prepare('SELECT COUNT(*) AS n FROM debrief_feedback WHERE app = ? AND day = ?')
			.bind(app.name, today)
			.all<{n: number}>();
		if (results[0].n >= limits.aDay) return 429;
		await db
			.prepare('INSERT INTO debrief_feedback (app, build, said, about, day) VALUES (?, ?, ?, ?, ?)')
			.bind(app.name, build, said, about, today)
			.all();
		return 204;
	},
	clean: (app, db, today) =>
		db
			.prepare('DELETE FROM debrief_feedback WHERE app = ? AND day < ?')
			.bind(app.name, today - (app.feedback?.keptDays ?? FEEDBACK_DEFAULTS.keptDays)),
};
