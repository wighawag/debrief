import {isCounted, LASTS_DAYS, MOST_AT_ONCE} from '@etherplay/debrief/app';
import type {Part} from './types.ts';

export const counts: Part = {
	path: 'counted',
	most: 10_000,
	uses: (app) => !!app.counts,
	async take({app, build, body: {since, what}, db, today}) {
		if (typeof since !== 'number' || !Number.isInteger(since)) return 400;
		if (since > today + 1 || since < today - LASTS_DAYS - 1) return 400;
		if (!Array.isArray(what) || !what.length || what.length > MOST_AT_ONCE) return 400;
		if (!what.every((one) => isCounted(one, app.counts!))) return 400;
		const add = db.prepare(
			`INSERT INTO debrief_counts (app, since, build, what, players) VALUES (?, ?, ?, ?, 1)
				ON CONFLICT (app, since, build, what) DO UPDATE SET players = players + 1`,
		);
		await db.batch([...new Set(what)].map((one) => add.bind(app.name, since, build, one)));
		return 204;
	},
};
