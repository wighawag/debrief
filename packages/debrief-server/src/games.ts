import {GAMES_DEFAULTS, isLevel} from '@etherplay/debrief/app';
import type {Part} from './types.ts';

/** Games that come without a word of their player. The build they come from is not kept. */
export const games: Part = {
	path: 'games',
	// every quote in it takes two characters
	most: 1000 + 2 * GAMES_DEFAULTS.most,
	uses: (app) => !!app.games,
	async take({app, body: {level, ended, steps, replay}, db, today}) {
		const config = {...GAMES_DEFAULTS, ...app.games!};
		if (typeof level !== 'string' || !isLevel(level, config)) return 400;
		if (typeof ended !== 'string' || !config.ends.includes(ended)) return 400;
		if (typeof steps !== 'number' || !Number.isInteger(steps) || steps < 0 || steps > 1e9) return 400;
		if (typeof replay !== 'string' || !replay || replay.length > config.most) return 400;
		const {results} = await db
			.prepare('SELECT COUNT(*) AS n, COALESCE(SUM(level = ?), 0) AS here FROM debrief_games WHERE app = ? AND day = ?')
			.bind(level, app.name, today)
			.all<{n: number; here: number}>();
		if (results[0].n >= config.aDay || results[0].here >= config.aDayEach) return 429;
		const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');
		await db.prepare('INSERT INTO debrief_games (id, app, day, level, ended, steps, replay) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(id, app.name, today, level, ended, steps, replay).all();
		return 204;
	},
	clean: (app, db, today) => db.prepare('DELETE FROM debrief_games WHERE app = ? AND day < ?').bind(app.name, today - (app.games?.keptDays ?? GAMES_DEFAULTS.keptDays)),
};
