import {isCounted, LASTS_DAYS, MOST_AT_ONCE, refOf} from '@etherplay/debrief/app';
import type {Part} from './types.ts';

export const counts: Part = {
	path: 'counted',
	most: 10_000,
	uses: (app) => !!app.counts,
	async take({app, build, body: {since, what, ref}, db, today}) {
		if (typeof since !== 'number' || !Number.isInteger(since)) return 400;
		if (since > today + 1 || since < today - LASTS_DAYS - 1) return 400;
		if (!Array.isArray(what) || !what.length || what.length > MOST_AT_ONCE) return 400;
		if (!what.every((one) => isCounted(one, app.counts!))) return 400;
		if (ref !== undefined && typeof ref !== 'string') return 400;
		// a page can know a link that this server does not yet: what it tells is not lost for that
		const from = refOf(ref, app.counts!);
		const all = [...new Set(what)];
		// one statement for each table: a database can limit how many a request may run.
		// `WHERE true`: without it SQLite takes ON CONFLICT for a join
		const add = (table: string, by: string, name: string) =>
			db
				.prepare(
					`INSERT INTO ${table} (app, since, ${by}, what, players) SELECT ?, ?, ?, value, 1 FROM json_each(?) WHERE true
						ON CONFLICT (app, since, ${by}, what) DO UPDATE SET players = players + 1`,
				)
				.bind(app.name, since, name, JSON.stringify(all));
		await db.batch([add('debrief_counts', 'build', build), ...(from ? [add('debrief_refs', 'ref', from)] : [])]);
		return 204;
	},
};
