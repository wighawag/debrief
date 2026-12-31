import {REPLAY_DEFAULTS} from '@etherplay/debrief/app';
import {feedback, takeFeedback} from './feedback.ts';
import type {Part, Statement} from './types.ts';

/** In place of `feedback`: it takes the game that a player sent with it too. */
export const feedbackWithReplay: Part = {
	...feedback,
	// every quote in it takes two characters
	most: feedback.most + 2 * REPLAY_DEFAULTS.most,
	async take(request) {
		const {app, body, db, today} = request;
		const {replay} = body;
		// the rest is no larger for it
		if (JSON.stringify({...body, replay: undefined}).length > feedback.most) return 413;
		const {most, aDay} = {...REPLAY_DEFAULTS, ...app.replay};
		// what they wrote matters more than their game, and an old page can send another one
		if (!app.replay || typeof replay !== 'string' || !replay || replay.length > most) return takeFeedback(request);
		const {results} = await db
			.prepare('SELECT COUNT(*) AS n FROM debrief_replays WHERE app = ? AND day = ?')
			.bind(app.name, today)
			.all<{n: number}>();
		if (results[0].n >= aDay) return takeFeedback(request);
		// the ids only go up, and nothing else is written in between
		const kept = db.prepare('INSERT INTO debrief_replays (feedback, app, day, replay) SELECT MAX(id), ?, ?, ? FROM debrief_feedback').bind(app.name, today, replay);
		return takeFeedback(request, [kept]);
	},
	clean: (app, db, today) => [
		feedback.clean!(app, db, today) as Statement,
		// also of feedback that was deleted by hand
		db.prepare('DELETE FROM debrief_replays WHERE app = ? AND feedback NOT IN (SELECT id FROM debrief_feedback)').bind(app.name),
	],
};
