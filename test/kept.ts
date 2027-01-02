import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {defineReport, read, type ReadOptions} from '../packages/debrief-server/src/read.ts';
import {NOW, TODAY} from './helpers.ts';

export const report = defineReport({
	app: 'game',
	title: 'The Game',
	began: 'start',
	steps: [['stage:1', 'Stage 1'], ['stage:2', 'Stage 2']],
	back: [['week', 'Within 7 days', 7]],
	hide: ['secret-\\w+'],
});
/** a database that was filled by hand */
export function kept(path = ':memory:') {
	const file = new DatabaseSync(path);
	for (const one of ['counts', 'errors', 'feedback', 'replays', 'games', 'refs']) file.exec(readFileSync(new URL(`../packages/debrief-server/schema/${one}.sql`, import.meta.url), 'utf8'));
	return {
		all: (sql: string) => file.prepare(sql).all() as any[],
		/** `ago`: days before today */
		count: (ago: number, what: string, players: number, app = 'game', build = 'main') =>
			file.prepare('INSERT INTO debrief_counts VALUES (?, ?, ?, ?, ?)').run(app, TODAY - ago, build, what, players),
		/** of players who came by a link: among those of `count`, and not added to them */
		came: (ago: number, ref: string, what: string, players: number, app = 'game') =>
			file.prepare('INSERT INTO debrief_refs VALUES (?, ?, ?, ?, ?)').run(app, TODAY - ago, ref, what, players),
		error: (first: number, last: number, message = 'x', app = 'game') =>
			file.prepare('INSERT INTO debrief_errors VALUES (?, ?, ?, ?, ?, ?, 2, ?, ?)').run(`${Math.random()}`, app, 'main', message, 'at secret-abc/x.js', '', TODAY - first, TODAY - last),
		wrote: (ago: number, said: string, app = 'game') =>
			file.prepare("INSERT INTO debrief_feedback (app, build, said, about, day) VALUES (?, 'main', ?, '', ?)").run(app, said, TODAY - ago),
		/** with what was wrote last */
		played: (replay: string, ago = 0, app = 'game') =>
			file.prepare('INSERT INTO debrief_replays SELECT MAX(id), ?, ?, ? FROM debrief_feedback').run(app, TODAY - ago, replay),
		/** sent by itself */
		sent: (level: string, ended = 'lost', ago = 0, replay = '{}', app = 'game') => {
			const id = crypto.randomUUID().replaceAll('-', '');
			file.prepare('INSERT INTO debrief_games VALUES (?, ?, ?, ?, ?, 12, ?)').run(id, app, TODAY - ago, level, ended, replay);
			return id;
		},
		get: (options: Partial<ReadOptions> = {}) =>
			read({query: async (list) => list.map((sql) => file.prepare(sql).all()), reports: [report], now: NOW, ...options}),
	};
}
